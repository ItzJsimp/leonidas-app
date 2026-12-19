import type { SubagentSpawnApproval } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { MergedFeedEvent } from "../../twoState/railFeed";
import {
  CLEARED_TODAY_LIMIT,
  applySkipOrder,
  buildQueueItems,
  filterQueue,
  nextQueueIndex,
  pushCleared,
  queueAge,
  queueChatCount,
  queueCounts,
  reconcileSelection,
  skipToEnd,
  type QueueThread,
} from "./approvalQueue.logic";

const thread = (over: Partial<QueueThread> = {}): QueueThread => ({
  id: "t1",
  environmentId: "env",
  title: "Chat one",
  archivedAt: null,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  updatedAt: "2026-12-18T10:00:00.000Z",
  ...over,
});

const spawn = (over: Partial<SubagentSpawnApproval> = {}): SubagentSpawnApproval =>
  ({
    id: "s1",
    threadId: "t9",
    threadTitle: "Spawn chat",
    subagent: "researcher",
    model: "claude-opus-5-5",
    account: "main",
    reason: "",
    filesInScope: [],
    toolCount: 0,
    estimatedStartTokens: 0,
    tierSource: "app",
    goodFor: "",
    requestedAt: "2026-12-18T10:05:00.000Z",
    ...over,
  }) as SubagentSpawnApproval;

const event = (over: Record<string, unknown> = {}): MergedFeedEvent =>
  ({
    id: "e1",
    type: "agent.finished",
    level: "needs_you",
    title: "Done",
    ts: "2026-12-18T10:10:00.000Z",
    count: 1,
    actor: { name: "agent" },
    target: { thread: "t1" },
    firstTs: "2026-12-18T10:10:00.000Z",
    mergedRead: false,
    ...over,
    mergedIds: [(over.id as string | undefined) ?? "e1"],
  }) as unknown as MergedFeedEvent;

const build = (over: Partial<Parameters<typeof buildQueueItems>[0]> = {}) =>
  buildQueueItems({ threads: [], spawnApprovals: [], events: [], marks: {}, ...over });

describe("buildQueueItems", () => {
  it("is empty with no sources", () => {
    expect(build()).toEqual([]);
  });

  it("reads waiting chats and skips archived ones", () => {
    const items = build({
      threads: [
        thread({ hasPendingApprovals: true }),
        thread({ id: "t2", hasPendingUserInput: true }),
        thread({ id: "t3", hasPendingApprovals: true, archivedAt: "2026-12-01T00:00:00Z" }),
      ],
    });
    expect(items.map((item) => [item.threadId, item.kind])).toEqual([
      ["t1", "approval"],
      ["t2", "question"],
    ]);
  });

  it("maps spawn approvals to approvals", () => {
    const [item] = build({ spawnApprovals: [spawn()] });
    expect(item).toMatchObject({ kind: "approval", source: "subagent", threadId: "t9" });
  });

  it("maps unread feed events and ignores read or info ones", () => {
    const items = build({
      events: [
        event({ id: "a", type: "agent.finished" }),
        event({ id: "b", type: "agent.failed", level: "failed", target: { thread: "t2" } }),
        event({ id: "c", type: "agent.updated", level: "info", target: { thread: "t3" } }),
        event({ id: "d", type: "agent.finished", target: { thread: "t4" } }),
      ],
      marks: { d: { read: true } } as never,
    });
    expect(items.map((item) => item.kind).toSorted()).toEqual(["failed", "review"]);
  });

  it("drops a feed alert covered by a live request for the same chat and kind", () => {
    const items = build({
      threads: [thread({ hasPendingApprovals: true })],
      events: [
        event({ id: "p", type: "agent.needs_permission", target: { thread: "t1" } }),
        event({ id: "q", type: "agent.needs_permission", target: { thread: "t7" } }),
      ],
    });
    expect(items.filter((item) => item.kind === "approval")).toHaveLength(2);
    expect(items.some((item) => item.id === "feed:p")).toBe(false);
  });

  it("keeps a feed question when the chat only waits on an approval", () => {
    const items = build({
      threads: [thread({ hasPendingApprovals: true })],
      events: [event({ id: "q", type: "agent.needs_input", target: { thread: "t1" } })],
    });
    expect(items.map((item) => item.kind)).toEqual(["approval", "question"]);
  });

  it("sorts approval, question, failed, review and newest first", () => {
    const items = build({
      threads: [
        thread({ id: "a", hasPendingApprovals: true, updatedAt: "2026-12-18T09:00:00Z" }),
        thread({ id: "b", hasPendingApprovals: true, updatedAt: "2026-12-18T11:00:00Z" }),
        thread({ id: "c", hasPendingUserInput: true }),
      ],
      events: [
        event({ id: "r", target: { thread: "x" } }),
        event({ id: "f", type: "agent.failed", level: "failed", target: { thread: "y" } }),
      ],
    });
    expect(items.map((item) => item.threadId)).toEqual(["b", "a", "c", "y", "x"]);
  });
});

describe("filters and counts", () => {
  const items = build({
    threads: [
      thread({ hasPendingApprovals: true }),
      thread({ id: "t2", hasPendingUserInput: true }),
    ],
    events: [event({ id: "r", target: { thread: "x" } })],
  });

  it("counts every kind", () => {
    expect(queueCounts(items)).toEqual({ all: 3, approval: 1, question: 1, review: 1, failed: 0 });
  });

  it("filters by kind", () => {
    expect(filterQueue(items, "question")).toHaveLength(1);
    expect(filterQueue(items, "all")).toHaveLength(3);
    expect(filterQueue(items, "failed")).toEqual([]);
  });

  it("counts distinct chats", () => {
    expect(queueChatCount(items)).toBe(3);
    expect(
      queueChatCount(
        build({ threads: [thread({ hasPendingApprovals: true, hasPendingUserInput: true })] }),
      ),
    ).toBe(1);
  });
});

describe("keyboard movement", () => {
  it("moves with j, k, arrows, Home and End, clamped", () => {
    expect(nextQueueIndex("j", 0, 3)).toBe(1);
    expect(nextQueueIndex("ArrowDown", 2, 3)).toBe(2);
    expect(nextQueueIndex("k", 1, 3)).toBe(0);
    expect(nextQueueIndex("ArrowUp", 0, 3)).toBe(0);
    expect(nextQueueIndex("Home", 2, 3)).toBe(0);
    expect(nextQueueIndex("End", 0, 3)).toBe(2);
  });

  it("does nothing for other keys or an empty list", () => {
    expect(nextQueueIndex("x", 0, 3)).toBeNull();
    expect(nextQueueIndex("j", 0, 0)).toBeNull();
  });
});

describe("skip and selection", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("moves a skipped item to the end", () => {
    expect(skipToEnd(list, "a").map((item) => item.id)).toEqual(["b", "c", "a"]);
    expect(skipToEnd(list, "zzz")).toEqual(list);
  });

  it("applies the skip order in sequence", () => {
    expect(applySkipOrder(list, ["a", "b"]).map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("keeps or repairs the selection", () => {
    expect(reconcileSelection(list, "b", 1)).toBe("b");
    expect(reconcileSelection(list, "gone", 1)).toBe("b");
    expect(reconcileSelection(list, "gone", 9)).toBe("c");
    expect(reconcileSelection([], "a", 0)).toBeUndefined();
  });
});

describe("pushCleared", () => {
  it("caps the history and keeps newest first", () => {
    let history: ReturnType<typeof pushCleared> = [];
    for (let i = 0; i < CLEARED_TODAY_LIMIT + 5; i += 1) {
      history = pushCleared(history, { id: `i${i}`, label: `Item ${i}`, at: i });
    }
    expect(history).toHaveLength(CLEARED_TODAY_LIMIT);
    expect(history[0]?.id).toBe(`i${CLEARED_TODAY_LIMIT + 4}`);
  });

  it("keeps one row for a repeated id", () => {
    const once = pushCleared([], { id: "x", label: "A", at: 1 });
    expect(pushCleared(once, { id: "x", label: "A", at: 2 })).toHaveLength(1);
  });
});

describe("queueAge", () => {
  it("formats minutes, hours and days", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    expect(queueAge(now - 20_000, now)).toBe("now");
    expect(queueAge(now - 2 * 60_000, now)).toBe("2m");
    expect(queueAge(now - 3 * 3_600_000, now)).toBe("3h");
    expect(queueAge(now - 2 * 86_400_000, now)).toBe("2d");
  });
});
