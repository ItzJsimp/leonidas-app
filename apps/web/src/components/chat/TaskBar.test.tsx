import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import { useComposerDraftStore } from "~/composerDraftStore";
import { startSendBackDraft } from "./sendBackDraft";
import { TaskStrip } from "./TaskStrip";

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
const boards: Record<string, ReturnType<typeof card>[]> = {
  "primary-env": [card("local-thread", "Local card", "review")],
  "remote-env": [
    card("remote-thread", "Remote card", "review"),
    card("busy-thread", "Busy card", "in_progress"),
    card("idle-thread", "Idle card", "in_progress"),
    card("todo-thread", "Waiting card", "todo"),
    { ...card("auto-thread", "Auto card", "in_progress"), kind: "agent_run" as const },
  ],
};

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("~/state/entities", () => ({
  useQuietThreadShell: (ref: { threadId: string }) =>
    ref.threadId === "busy-thread" ? { runtime: { status: "running" } } : null,
}));
vi.mock("~/state/environments", () => ({ usePrimaryEnvironmentId: () => "primary-env" }));
vi.mock("~/components/workspace/useActiveAiosWorkspace", () => ({
  useActiveAiosWorkspace: () => ({ scope: {}, scopeReady: true }),
}));
vi.mock("~/state/taskBoard", () => ({
  taskBoardWorkspaceQuery: (target: { environmentId: string }) => target.environmentId,
  taskBoardCardUpdate: {},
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
    <TaskStrip
      environmentId={EnvironmentId.make(environmentId)}
      threadId={ThreadId.make(threadId)}
    />,
  );

describe("TaskStrip", () => {
  it("names the card and says the chat is working on it", () => {
    const html = render("remote-env", "busy-thread");
    expect(html).toContain("Task card");
    expect(html).toContain("Busy card");
    expect(html).toContain("High");
    expect(html).toContain("Working now");
    expect(html).toContain("Open card");
    expect(html).not.toContain("Approve and close");
  });

  it("shows the status, not Working now, when the chat is idle", () => {
    const html = render("remote-env", "idle-thread");
    expect(html).toContain("In progress");
    expect(html).not.toContain("Working now");
  });

  it("asks for a decision on the card from the chat's own machine", () => {
    const html = render("remote-env", "remote-thread");
    expect(html).toContain("Remote card");
    expect(html).toContain("Send back");
    expect(html).toContain("Approve and close");
  });

  it("calls an automatic request card a task", () => {
    const html = render("remote-env", "auto-thread");
    expect(html).toContain("Auto card");
    expect(html).not.toContain("Task card");
  });

  it("stays hidden before work starts", () => {
    expect(render("remote-env", "todo-thread")).toBe("");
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
