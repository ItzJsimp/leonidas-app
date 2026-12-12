import { ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  EMPTY_DRAFT_SYNC_META,
  hasUnsentLocalEdit,
  remotePromptToApply,
} from "./composerDraftSync.logic";

const remote = (over: Partial<{ prompt: string; updatedAt: number; deviceId: string }> = {}) => ({
  threadId: ThreadId.make("t1"),
  prompt: "from phone",
  updatedAt: 100,
  deviceId: "phone",
  ...over,
});

describe("composer draft sync", () => {
  it("applies a newer remote prompt to an untouched composer", () => {
    expect(
      remotePromptToApply({
        local: "",
        meta: EMPTY_DRAFT_SYNC_META,
        remote: remote(),
        deviceId: "desktop",
      }),
    ).toEqual(remote());
  });

  it("keeps unsent local text instead of the remote prompt", () => {
    expect(
      remotePromptToApply({
        local: "typing",
        meta: { updatedAt: 50, syncedPrompt: "" },
        remote: remote(),
        deviceId: "desktop",
      }),
    ).toBeNull();
  });

  it("ignores its own writes and older remotes", () => {
    const meta = { updatedAt: 100, syncedPrompt: "x" };
    expect(
      remotePromptToApply({
        local: "x",
        meta,
        remote: remote({ deviceId: "desktop" }),
        deviceId: "desktop",
      }),
    ).toBeNull();
    expect(
      remotePromptToApply({
        local: "x",
        meta,
        remote: remote({ updatedAt: 100 }),
        deviceId: "desktop",
      }),
    ).toBeNull();
  });

  it("applies a remote clear to a synced composer", () => {
    expect(
      remotePromptToApply({
        local: "sent text",
        meta: { updatedAt: 50, syncedPrompt: "sent text" },
        remote: remote({ prompt: "" }),
        deviceId: "desktop",
      })?.prompt,
    ).toBe("");
  });

  it("flags a first-time non-empty local prompt as unsent", () => {
    expect(hasUnsentLocalEdit("old draft", EMPTY_DRAFT_SYNC_META)).toBe(true);
    expect(hasUnsentLocalEdit("", EMPTY_DRAFT_SYNC_META)).toBe(false);
  });
});
