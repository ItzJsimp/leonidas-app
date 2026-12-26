import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  add: vi.fn((_options: unknown) => "toast"),
  createDraft: vi.fn(() => "draft-1"),
  status: "running",
  route: {} as Record<string, string>,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({
    navigate: mocks.navigate,
    state: { matches: [{ params: mocks.route }] },
  }),
}));
vi.mock("../ui/toast", async (original) => ({
  ...(await original<object>()),
  toastManager: { add: mocks.add, close: vi.fn() },
}));
vi.mock("~/hooks/useSettings", async (original) => ({
  ...(await original<object>()),
  useClientSettings: () => ({}),
}));
vi.mock("~/state/entities", async (original) => ({
  ...(await original<object>()),
  useThreadShell: () => ({ title: "Old chat" }),
  useThreadProjection: () => ({
    projection: {
      runs: [{ id: "run", userMessageId: "message", status: mocks.status }],
      turnItems: [
        {
          type: "assistant_message",
          runId: "run",
          ordinal: 1,
          text: "```text\nGo on.\n```",
          streaming: false,
        },
      ],
    },
  }),
}));
vi.mock("~/lib/handoffToNewChat", async (original) => ({
  ...(await original<object>()),
  createHandoffDraft: mocks.createDraft,
}));

import { usePendingHandoffStore } from "~/lib/handoffToNewChat";
import { HandoffCoordinator } from "./HandoffCoordinator";

const threadRef = { environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("old") };

function startHandoff() {
  vi.clearAllMocks();
  mocks.status = "running";
  mocks.route = { environmentId: "env", threadId: "old" };
  usePendingHandoffStore.setState({ pending: {} });
  usePendingHandoffStore.getState().start(threadRef, MessageId.make("message"));
}

it("opens the new chat once when the agent finishes", async () => {
  startHandoff();
  await using screen = await render(<HandoffCoordinator key="running" />);
  expect(mocks.createDraft).not.toHaveBeenCalled();
  mocks.status = "completed";
  await screen.rerender(<HandoffCoordinator key="completed" />);
  await screen.rerender(<HandoffCoordinator key="again" />);
  expect(mocks.createDraft).toHaveBeenCalledOnce();
  expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith({
    to: "/draft/$draftId",
    params: { draftId: "draft-1" },
  });
  expect(usePendingHandoffStore.getState().pending).toEqual({});
});

it("does not move a user who left the chat", async () => {
  startHandoff();
  mocks.route = { environmentId: "env", threadId: "other" };
  mocks.status = "completed";
  await using _screen = await render(<HandoffCoordinator />);
  expect(mocks.createDraft).toHaveBeenCalledOnce();
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(mocks.add).toHaveBeenCalledOnce();
  const toast = mocks.add.mock.calls[0]![0] as { actionProps: { onClick: () => void } };
  toast.actionProps.onClick();
  expect(mocks.navigate).toHaveBeenCalledOnce();
});

it("makes no chat when the turn is stopped", async () => {
  startHandoff();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  mocks.status = "interrupted";
  await using _screen = await render(<HandoffCoordinator />);
  // A restart resumes the run a moment later, so the error waits.
  expect(mocks.add).not.toHaveBeenCalled();
  vi.advanceTimersByTime(10_000);
  vi.useRealTimers();
  expect(mocks.createDraft).not.toHaveBeenCalled();
  expect(mocks.add).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  expect(usePendingHandoffStore.getState().pending).toEqual({});
});
