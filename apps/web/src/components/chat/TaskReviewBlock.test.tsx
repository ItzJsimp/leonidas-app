import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import { useComposerDraftStore } from "~/composerDraftStore";
import { startSendBackDraft } from "./sendBackDraft";
import { TaskReviewBlock } from "./TaskReviewBlock";

const card = (threadId: string, title: string, status: string) => ({
  id: title,
  title,
  status,
  updatedAt: "2026-11-08T10:00:00Z",
  threadIds: [threadId],
  claimedAgent: null,
  checklist: null,
  history: [],
});

// Two machines, each with its own task board.
const boards: Record<string, ReturnType<typeof card>[]> = {
  "primary-env": [card("local-thread", "Local card", "review")],
  "remote-env": [
    card("remote-thread", "Remote card", "review"),
    card("busy-thread", "Busy card", "in_progress"),
  ],
};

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
    <TaskReviewBlock
      environmentId={EnvironmentId.make(environmentId)}
      threadId={ThreadId.make(threadId)}
    />,
  );

describe("TaskReviewBlock", () => {
  it("shows the card in review from the chat's own machine", () => {
    const html = render("remote-env", "remote-thread");
    expect(html).toContain("Remote card");
    expect(html).toContain("Approve and close");
  });

  it("stays hidden while the card is not in review", () => {
    expect(render("remote-env", "busy-thread")).toBe("");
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
