import * as Schema from "effect/Schema";

/** One card an on-duty agent is running now, for the live card on the board. */
export const DutyRun = Schema.Struct({
  taskId: Schema.String,
  threadId: Schema.String,
  agentId: Schema.String,
  startedAt: Schema.String,
  /** The latest steps the agent took, oldest first. */
  steps: Schema.Array(Schema.String),
});
export type DutyRun = typeof DutyRun.Type;

export const DutiesStatusInput = Schema.Struct({});
export type DutiesStatusInput = typeof DutiesStatusInput.Type;

export const DutiesStatusResult = Schema.Struct({
  /** False with a reason when Duties cannot run, such as no AIOS folder. */
  enabled: Schema.Boolean,
  reason: Schema.NullOr(Schema.String),
  paused: Schema.Boolean,
  runs: Schema.Array(DutyRun),
  /** One line per on-duty agent that is idle: why it started nothing. */
  idle: Schema.Array(Schema.Struct({ agentId: Schema.String, reason: Schema.String })),
});
export type DutiesStatusResult = typeof DutiesStatusResult.Type;
