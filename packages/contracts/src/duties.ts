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

/** One agent on duty: the Stage it owns, how far it may finish, and the engine it runs on. */
export const DutyConfig = Schema.Struct({
  agentId: Schema.String,
  stage: Schema.String,
  autonomy: Schema.Literals(["stop-at-review", "full-finish"]),
  /** `<providerInstanceId>/<model>`, or `auto` to pick the subscription with quota to spare. */
  engine: Schema.String,
  onDuty: Schema.Boolean,
  dailyNewCardCap: Schema.Number,
});
export type DutyConfig = typeof DutyConfig.Type;

/** The three spend brakes. Null turns a brake off. */
export const DutyBrakes = Schema.Struct({
  quotaReserve: Schema.NullOr(Schema.Number),
  dailyDollarCap: Schema.NullOr(Schema.Number),
  awayHours: Schema.NullOr(Schema.Struct({ from: Schema.Number, to: Schema.Number })),
});
export type DutyBrakes = typeof DutyBrakes.Type;

export const DutiesStatusResult = Schema.Struct({
  /** False with a reason when Duties cannot run, such as no AIOS folder. */
  enabled: Schema.Boolean,
  reason: Schema.NullOr(Schema.String),
  paused: Schema.Boolean,
  runs: Schema.Array(DutyRun),
  /** Blocked cards that on-duty agents own or filed, for the tray count. */
  blocked: Schema.Number,
  /** One line per on-duty agent that is idle: why it started nothing. */
  idle: Schema.Array(Schema.Struct({ agentId: Schema.String, reason: Schema.String })),
  /** Every configured Duty, on or off. */
  duties: Schema.Array(DutyConfig),
  /** What each agent noted after its runs, oldest first. An older server sends none. */
  lessons: Schema.optionalKey(
    Schema.Array(Schema.Struct({ agentId: Schema.String, lines: Schema.Array(Schema.String) })),
  ),
  brakes: DutyBrakes,
  /** The user's parallel-run cap (1 to 8). Null means the default. */
  parallelCap: Schema.NullOr(Schema.Number),
});
export type DutiesStatusResult = typeof DutiesStatusResult.Type;

/** Saves one agent's Duty and the shared brakes. The server clamps the cap and checks the brakes. */
export const DutiesConfigureInput = Schema.Struct({
  duty: DutyConfig,
  brakes: DutyBrakes,
  parallelCap: Schema.NullOr(Schema.Number),
});
export type DutiesConfigureInput = typeof DutiesConfigureInput.Type;

/** The one switch that pauses or resumes every Duty. A pause stops new runs at once. */
export const DutiesSetPausedInput = Schema.Struct({ paused: Schema.Boolean });
export type DutiesSetPausedInput = typeof DutiesSetPausedInput.Type;

/** Deletes one of an agent's lessons. */
export const DutiesRemoveLessonInput = Schema.Struct({
  agentId: Schema.String,
  lesson: Schema.String,
});
export type DutiesRemoveLessonInput = typeof DutiesRemoveLessonInput.Type;

/** Replays a Duty on the last 20 finished cards. No model runs. */
export const DutiesDryRunInput = Schema.Struct({ duty: DutyConfig });
export type DutiesDryRunInput = typeof DutiesDryRunInput.Type;

export const DutiesDryRunResult = Schema.Struct({
  sampled: Schema.Number,
  wouldTake: Schema.Number,
  /** 0 to 1, or null when the Duty would have taken no card. */
  passRate: Schema.NullOr(Schema.Number),
  estimatedCost: Schema.Number,
});
export type DutiesDryRunResult = typeof DutiesDryRunResult.Type;
