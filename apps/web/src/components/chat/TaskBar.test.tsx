import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import { useComposerDraftStore } from "~/composerDraftStore";
import { startSendBackDraft } from "./sendBackDraft";
import { TaskBar } from "./TaskBar";

const card = (threadId: string, title: string, status: string) => ({
  id: title,
  title,
  status,
  updatedAt: "2026-11-08T10:00:00Z",
  threadIds: [threadId],
  claimedAgent: null,
  checklist: null,
  history: [],
  priority: "high",
  projectSlug: "reports",
  kind: undefined as "agent_run" | undefined,
});

// Two machines, each with its own task board.
type Card = ReturnType<typeof card> & {
  gates?: ReadonlyArray<{ item: number; text: string; done: boolean }>;
};
const boards: Record<string, Card[]> = {
  "primary-env": [card("local-thread", "Local card", "review")],
  "remote-env": [
    card("remote-thread", "Remote card", "review"),
    card("busy-thread", "Busy card", "in_progress"),
    card("idle-thread", "Idle card", "in_progress"),
    card("todo-thread", "Waiting card", "todo"),
    card("done-thread", "Done card", "done"),
    {
      ...card("gate-thread", "Gated card", "in_progress"),
      gates: [
        { item: 1, text: "write the code", done: true },
        { item: 2, text: "wire the button", done: false },
      ],
    },
    card("bare-thread", "Bare card", "in_progress"),
    { ...card("auto-thread", "Auto card", "in_progress"), kind: "agent_run" as const },
  ],
};

// The saved open or closed choice. Server rendering reads a store's first state only, so the test owns it.
const bar = { expanded: false };
vi.mock("./taskBarStore", () => ({
  useTaskBarStore: (select: (state: object) => unknown) =>
    select({ expanded: bar.expanded, setExpanded: () => {} }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("~/state/entities", () => ({
  useThreadShells: () => [],
  useThreadProjection: () => null,
  useQuietThreadShell: (ref: { threadId: string }) =>
    ["busy-thread", "gate-thread", "bare-thread"].includes(ref.threadId)
      ? { runtime: { status: "running" } }
      : null,
}));
vi.mock("~/state/environments", () => ({ usePrimaryEnvironmentId: () => "primary-env" }));
vi.mock("~/components/workspace/useActiveAiosWorkspace", () => ({
  useActiveAiosWorkspace: () => ({ scope: {}, scopeReady: true }),
}));
vi.mock("~/state/taskBoard", () => ({
  taskBoardWorkspaceQuery: (target: { environmentId: string }) => target.environmentId,
  taskBoardCardUpdate: {},
  taskBoardCardCreate: {},
}));
vi.mock("~/state/query", () => ({
  useEnvironmentQuery: (environmentId: string | null) => ({
    data: environmentId ? { tasks: boards[environmentId], member: null } : null,
    refresh: () => {},
  }),
}));
vi.mock("~/state/use-atom-command", () => ({ useAtomCommand: () => async () => {} }));

const render = (environmentId: string, threadId: string) =>
  renderToStaticMarkup(
    <TaskBar
      environmentId={EnvironmentId.make(environmentId)}
      threadId={ThreadId.make(threadId)}
    />,
  );

const renderAt = (expanded: boolean, environmentId: string, threadId: string) => {
  bar.expanded = expanded;
  return render(environmentId, threadId);
};

describe("TaskBar collapsed", () => {
  it("is one line with status, title and a closed toggle by default", () => {
    bar.expanded = false;
    const html = render("remote-env", "idle-thread");
    expect(html).toContain("Idle card");
    expect(html).toContain("In progress");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Open card");
    expect(html).not.toContain("Approve and close");
  });

  it("shows a card that has not started", () => {
    expect(renderAt(false, "remote-env", "todo-thread")).toContain("Waiting card");
  });

  it("shows the current gate in place of the title while the chat runs a gated card", () => {
    const html = renderAt(false, "remote-env", "gate-thread");
    expect(html).toContain("Gate 2 of 2: wire the button");
    expect(html).not.toContain(">Gated card<");
  });

  it("keeps the title while the chat runs a card with no gates", () => {
    const html = renderAt(false, "remote-env", "bare-thread");
    expect(html).toContain(">Bare card<");
    expect(html).not.toContain("Gate ");
  });

  it("says Working now while the chat runs", () => {
    expect(renderAt(false, "remote-env", "busy-thread")).toContain("Working now");
  });
});

describe("TaskBar expanded", () => {
  it("shows the full card and Mark done while work goes on", () => {
    const html = renderAt(true, "remote-env", "idle-thread");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("Task card · High · reports");
    expect(html).toContain("Open card");
    expect(html).toContain("Mark done");
    expect(html).not.toContain("Approve and close");
  });

  it("asks for a decision at review on the chat's own machine", () => {
    const html = renderAt(true, "remote-env", "remote-thread");
    expect(html).toContain("Send back");
    expect(html).toContain("Approve and close");
    expect(html).not.toContain("Mark done");
  });

  it("shows nothing for a card an older version made from the request", () => {
    expect(renderAt(true, "remote-env", "auto-thread")).toBe("");
  });
});

describe("TaskBar phone buttons", () => {
  it("are 36 px tall on a phone, not 44 px", () => {
    const html = renderAt(true, "remote-env", "remote-thread");
    expect(html).toContain("max-sm:h-9");
    expect(html).not.toContain("max-sm:h-11");
  });
});

describe("TaskBar surface", () => {
  it.each([false, true])("is a composer tab like the ones above it (open: %s)", (open) => {
    const html = renderAt(open, "remote-env", "idle-thread");
    expect(html).toMatch(/^<div data-slot="composer-banner-attachment"/);
    expect(html).toContain('data-composer-banner-surface="attached"');
  });
});

describe("TaskBar hidden", () => {
  // The tab column hides only while it is empty, so a hidden bar must leave no element behind.
  it("renders nothing for a closed card", () => {
    expect(renderAt(true, "remote-env", "done-thread")).toBe("");
  });
});

describe("Send back", () => {
  const draftAfterSendBack = (name: string, draft: string) => {
    const target = scopeThreadRef(EnvironmentId.make("primary-env"), ThreadId.make(name));
    const drafts = useComposerDraftStore.getState();
    if (draft) drafts.setPrompt(target, draft);
    startSendBackDraft(target);
    return useComposerDraftStore.getState().draftsByThreadKey[scopedThreadKey(target)]?.prompt;
  };

  it("starts the reply in an empty composer", () => {
    expect(draftAfterSendBack("empty-draft", "")).toBe("Sent back: ");
  });

  it("keeps an existing draft", () => {
    expect(draftAfterSendBack("full-draft", "Please check the graph.")).toBe(
      "Please check the graph.",
    );
  });
});
