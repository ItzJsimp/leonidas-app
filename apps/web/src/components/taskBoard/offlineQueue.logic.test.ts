import { describe, expect, it } from "vite-plus/test";

import {
  enqueueEdit,
  isOfflineFailure,
  queuedLabel,
  replayAll,
  replayPatch,
} from "./offlineQueue.logic";
import type { TaskView } from "./taskBoard.logic";

const task = { id: "t1" } as unknown as TaskView;
const edit = (patch: object) => ({ task, patch, failureTitle: "x" }) as never;

describe("isOfflineFailure", () => {
  it("recognizes a lost connection but not a refusal", () => {
    expect(isOfflineFailure({ message: "Socket is not connected" })).toBe(true);
    expect(isOfflineFailure({ _tag: "RpcClientError", message: "x" })).toBe(true);
    expect(isOfflineFailure(new Error("The RPC session disconnected."))).toBe(true);
    expect(isOfflineFailure({ reason: "stale_revision", message: "changed" })).toBe(false);
    expect(isOfflineFailure({ message: "Could not write the card" })).toBe(false);
    expect(isOfflineFailure(null)).toBe(false);
  });
});

describe("replayPatch", () => {
  const seen = { title: "a", expectedUpdatedAt: "v1" };

  it("keeps the version check for the first edit to a card", () => {
    expect(replayPatch(edit(seen), new Set())).toEqual(seen);
  });

  it("drops it for later edits to a card already written in this pass", () => {
    expect(replayPatch(edit(seen), new Set(["t1"]))).toEqual({ title: "a" });
  });

  it("never drops it for an edit by item number", () => {
    const byNumber = { check: [{ item: 1, done: true }], expectedUpdatedAt: "v1" };
    expect(replayPatch(edit(byNumber), new Set(["t1"]))).toEqual(byNumber);
  });
});

describe("queue", () => {
  it("keeps edits in the order they were made", () => {
    const first = edit({ title: "a" });
    const second = edit({ title: "b" });
    expect(enqueueEdit(enqueueEdit([], first), second)).toEqual([first, second]);
  });

  it("words the count in plain English", () => {
    expect(queuedLabel(1)).toBe("1 change is waiting for the connection");
    expect(queuedLabel(3)).toBe("3 changes are waiting for the connection");
  });
});

describe("replayAll", () => {
  const other = { id: "t2" } as unknown as TaskView;
  const a = { task, patch: {}, failureTitle: "a" };
  const b = { task: other, patch: {}, failureTitle: "b" };
  const c = { task, patch: {}, failureTitle: "c" };

  it("keeps nothing when every edit is sent", async () => {
    expect((await replayAll([a, b], async () => "sent")).size).toBe(0);
  });

  it("stops at the first edit that finds no connection and keeps it and the rest", async () => {
    const calls: string[] = [];
    const kept = await replayAll([a, b, c], async (edit) => {
      calls.push(edit.failureTitle);
      return edit === b ? "offline" : "sent";
    });
    expect(calls).toEqual(["a", "b"]);
    expect([...kept]).toEqual([b, c]);
  });

  it("tells later edits which cards were already written", async () => {
    const seen: boolean[] = [];
    await replayAll([a, c], async (edit, written) => {
      seen.push(written.has(edit.task.id));
      return "sent";
    });
    expect(seen).toEqual([false, true]);
  });
});
