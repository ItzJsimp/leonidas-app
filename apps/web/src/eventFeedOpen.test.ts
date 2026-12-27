import { completeFeedEvent, type FeedEventDraft } from "@t3tools/contracts";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { openFeedEvent } from "./eventFeedOpen";

const state = vi.hoisted(() => ({
  shells: new Map<string, { deletedAt: string | null } | null>(),
  toastAdd: vi.fn(),
}));

vi.mock("./state/entities", () => ({
  readThreadShell: (ref: { threadId: string }) => state.shells.get(ref.threadId) ?? null,
}));
vi.mock("./components/ui/toast", () => ({ toastManager: { add: state.toastAdd } }));
vi.mock("./localApi", () => ({ ensureLocalApi: () => ({ shell: { openExternal: vi.fn() } }) }));

const ENVIRONMENT_ID = "env_1" as never;

const openChatEvent = (threadId: string) =>
  completeFeedEvent(
    {
      level: "info",
      type: "agent.finished",
      title: "Agent finished",
      actor: { kind: "agent", name: "Leonidas" },
      actions: [{ label: "Open chat", kind: "open_thread", ref: threadId }],
    } as FeedEventDraft,
    Date.UTC(2026, 9, 21, 12, 0, 0),
  );

describe("openFeedEvent", () => {
  beforeEach(() => {
    state.shells.clear();
    state.toastAdd.mockClear();
  });

  it("says the chat is gone instead of opening a blank chat when it is missing", () => {
    const navigate = vi.fn();
    openFeedEvent(openChatEvent("thr_missing"), ENVIRONMENT_ID, navigate as never);
    expect(navigate).not.toHaveBeenCalled();
    expect(state.toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: "This chat is no longer available" }),
    );
  });

  it("treats a deleted chat as gone too", () => {
    state.shells.set("thr_deleted", { deletedAt: "2026-10-01T00:00:00.000Z" });
    const navigate = vi.fn();
    openFeedEvent(openChatEvent("thr_deleted"), ENVIRONMENT_ID, navigate as never);
    expect(navigate).not.toHaveBeenCalled();
    expect(state.toastAdd).toHaveBeenCalledTimes(1);
  });

  it("opens the automation a notice names", () => {
    const navigate = vi.fn();
    const event = completeFeedEvent(
      {
        level: "needs_you",
        type: "automation.stopped",
        title: "Automation turned off",
        actor: { kind: "app", name: "Leonidas" },
        target: { automation: "scheduled-task:1" },
      },
      Date.UTC(2026, 9, 21, 12, 0, 0),
    );
    openFeedEvent(event, ENVIRONMENT_ID, navigate as never);
    expect(navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "/automations",
        search: { id: expect.stringContaining("scheduled-task:1") },
      }),
    );
  });

  it("opens a live chat without a notice", () => {
    state.shells.set("thr_live", { deletedAt: null });
    const navigate = vi.fn();
    openFeedEvent(openChatEvent("thr_live"), ENVIRONMENT_ID, navigate as never);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(state.toastAdd).not.toHaveBeenCalled();
  });
});
