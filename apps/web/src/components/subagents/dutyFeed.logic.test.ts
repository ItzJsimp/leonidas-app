import type { DutyRun, FeedEvent } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { dutyFeed } from "./dutyFeed.logic";

const run = (agentId: string, taskId: string): DutyRun => ({
  taskId,
  threadId: `duty:${taskId}:1`,
  agentId,
  startedAt: "2026-12-21T09:00:00Z",
  steps: ["Reading the card"],
});
const worked = (id: string, ts: string, chat: string, thread: string, level = "info") =>
  ({
    v: 1,
    id,
    ts,
    level,
    type: "task.worked",
    title: "worked",
    actor: { kind: "agent", name: "codex" },
    chat,
    target: { thread, task: "card-a" },
  }) as unknown as FeedEvent;

describe("dutyFeed", () => {
  it("is empty with no runs", () => {
    expect(dutyFeed(undefined, [], "builder", 5)).toEqual({ current: [], past: [] });
  });

  it("lists one live run for the agent only", () => {
    const status = { runs: [run("builder", "card-a"), run("other", "card-b")] };
    const feed = dutyFeed(status, [], "builder", 5);
    expect(feed.current.map((item) => item.taskId)).toEqual(["card-a"]);
    expect(feed.past).toEqual([]);
  });

  it("lists finished Duty runs newest first and skips other chats", () => {
    const events = [
      worked("evt_1", "2026-12-20T10:00:00Z", "builder: Fix A", "duty:card-a:1"),
      worked("evt_2", "2026-12-21T08:00:00Z", "builder: Fix B", "duty:card-a:2", "failed"),
      worked("evt_3", "2026-12-21T07:00:00Z", "other: Fix C", "duty:card-a:3"),
      worked("evt_4", "2026-12-21T06:00:00Z", "builder: by hand", "thread-9"),
    ];
    const feed = dutyFeed({ runs: [] }, events, "builder", 5);
    expect(feed.past.map((item) => [item.title, item.failed])).toEqual([
      ["Fix B", true],
      ["Fix A", false],
    ]);
    expect(dutyFeed({ runs: [] }, events, "builder", 1).past).toHaveLength(1);
  });
});
