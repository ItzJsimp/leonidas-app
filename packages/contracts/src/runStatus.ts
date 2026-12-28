import type { OrchestrationV2RunStatus } from "./orchestrationV2.ts";

/** Where each run status stands. A new status does not compile until it has a place here. */
const RUN_STAGE = {
  queued: "queued",
  preparing: "replying",
  starting: "replying",
  running: "replying",
  waiting: "draining",
  completed: "ended",
  interrupted: "ended",
  failed: "ended",
  cancelled: "ended",
  rolled_back: "ended",
} as const satisfies Record<OrchestrationV2RunStatus, "queued" | "replying" | "draining" | "ended">;

type RunStatusAt<Stage> = {
  [Status in OrchestrationV2RunStatus]: (typeof RUN_STAGE)[Status] extends Stage ? Status : never;
}[OrchestrationV2RunStatus];

export type EndedRunStatus = RunStatusAt<"ended">;
export type StartedRunStatus = RunStatusAt<"replying" | "draining">;
export type ReplyingRunStatus = RunStatusAt<"replying">;
export type OpenRunStatus = RunStatusAt<"queued" | "replying" | "draining">;

/** A run status, or what a thread without a run shows in its place. */
type MaybeRunStatus = OrchestrationV2RunStatus | "idle" | null | undefined;

const stageOf = (status: MaybeRunStatus) =>
  status === null || status === undefined || status === "idle" ? null : RUN_STAGE[status];

/** The run has not ended. A queued message counts. */
export function isRunOpen(status: MaybeRunStatus): status is OpenRunStatus {
  return isRunStarted(status) || stageOf(status) === "queued";
}

/** The run left the queue and has not ended, so the next message must wait for it. */
export function isRunStarted(status: MaybeRunStatus): status is StartedRunStatus {
  return isRunReplying(status) || stageOf(status) === "draining";
}

/**
 * The provider works on the reply now. A `waiting` run does not count: its reply is over, and only
 * follow-up work such as the checkpoint still drains.
 */
export function isRunReplying(status: MaybeRunStatus): status is ReplyingRunStatus {
  return stageOf(status) === "replying";
}

/** The run is over, for any reason. */
export function isRunEnded(status: MaybeRunStatus): status is EndedRunStatus {
  return stageOf(status) === "ended";
}
