import type { DutiesStatusResult, DutyRun, FeedEvent } from "@t3tools/contracts";

interface PastDutyRun {
  readonly id: string;
  readonly threadId: string;
  readonly taskId: string | null;
  readonly title: string;
  readonly ts: string;
  readonly failed: boolean;
}

interface DutyFeed {
  readonly current: ReadonlyArray<DutyRun>;
  readonly past: ReadonlyArray<PastDutyRun>;
}

/**
 * One agent's feed: the cards it runs now, then its finished Duty runs, newest first. The runner
 * names each run thread `duty:<card>:<time>` and its chat `<agent>: <card title>`, and the Task
 * ledger (`task.worked`) keeps one entry per finished run.
 */
export function dutyFeed(
  status: Pick<DutiesStatusResult, "runs"> | null | undefined,
  events: ReadonlyArray<FeedEvent>,
  agentId: string,
  limit: number,
): DutyFeed {
  const prefix = `${agentId}: `;
  const past = events
    .filter(
      (event) =>
        event.type === "task.worked" &&
        event.target?.thread?.startsWith("duty:") === true &&
        event.chat?.startsWith(prefix) === true,
    )
    .toSorted((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
    .slice(0, limit)
    .map((event) => ({
      id: event.id,
      threadId: event.target!.thread!,
      taskId: event.target?.task ?? null,
      title: event.chat!.slice(prefix.length),
      ts: event.ts,
      failed: event.level === "failed",
    }));
  return { current: status?.runs.filter((run) => run.agentId === agentId) ?? [], past };
}
