import * as Schema from "effect/Schema";

/**
 * Scribe engine: the Rust dictation process. The server is its only client
 * (contract: services/scribe-engine/contract.md). The web app reads it only
 * through the `scribe.*` RPCs below.
 */

export const ScribeEngineState = Schema.Literals(["ready", "listening", "processing", "mic_error"]);
export type ScribeEngineState = typeof ScribeEngineState.Type;

export const ScribeRecordMode = Schema.Literals(["hold", "toggle"]);
export type ScribeRecordMode = typeof ScribeRecordMode.Type;

/** One saved dictation (`GET /v1/history`, private flag added in contract v1.4). */
export const ScribeHistoryItem = Schema.Struct({
  id: Schema.String,
  at: Schema.String,
  // `rewrite` is a preset rewrite. A plain string, so one unknown mode cannot break the whole page.
  mode: Schema.String,
  app: Schema.String,
  rawText: Schema.String,
  cleanedText: Schema.String,
  words: Schema.Number,
  metrics: Schema.Struct({
    transcribeMs: Schema.Number,
    polishMs: Schema.Number,
    totalMs: Schema.Number,
  }),
  pasted: Schema.Boolean,
  private: Schema.optional(Schema.Boolean),
  preset: Schema.optional(Schema.String),
});
export type ScribeHistoryItem = typeof ScribeHistoryItem.Type;

export const ScribeHistoryPage = Schema.Struct({
  items: Schema.Array(ScribeHistoryItem),
  next: Schema.NullOr(Schema.String),
});
export type ScribeHistoryPage = typeof ScribeHistoryPage.Type;

/** Events as the engine sends them on `GET /v1/events` (v1.11 adds `captureTarget`). */
export const ScribeEngineWireEvent = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("state"),
    state: ScribeEngineState,
    captureTarget: Schema.optional(Schema.String),
    at: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("partial"),
    text: Schema.String,
    captureTarget: Schema.optional(Schema.String),
    at: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("transcript"),
    text: Schema.String,
    raw: Schema.optional(Schema.String),
    durationMs: Schema.Number,
    pasted: Schema.Boolean,
    engine: Schema.optional(Schema.Literals(["groq", "local"])),
    captureTarget: Schema.optional(Schema.String),
    at: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("error"),
    code: Schema.String,
    message: Schema.String,
    at: Schema.String,
  }),
  Schema.Struct({ type: Schema.Literal("history"), item: ScribeHistoryItem }),
]);
export type ScribeEngineWireEvent = typeof ScribeEngineWireEvent.Type;

/** How the server sees the engine process. `unmanaged` means no supervisor owns it. */
export const ScribeEngineProcess = Schema.Struct({
  status: Schema.Literals(["unmanaged", "starting", "running", "stopped", "crashed"]),
  restarts: Schema.Number,
  lastRestartAt: Schema.NullOr(Schema.String),
});
export type ScribeEngineProcess = typeof ScribeEngineProcess.Type;

/** What `scribe.subscribeEvents` streams: engine events plus server-side link and process events. */
export const ScribeLiveEvent = Schema.Union([
  ScribeEngineWireEvent,
  Schema.Struct({
    type: Schema.Literal("connection"),
    connected: Schema.Boolean,
    at: Schema.String,
  }),
  Schema.Struct({ type: Schema.Literal("process"), process: ScribeEngineProcess }),
]);
export type ScribeLiveEvent = typeof ScribeLiveEvent.Type;

export const ScribeStartInput = Schema.Struct({
  mode: ScribeRecordMode,
  /** v1.11: explicitly claim or skip Composer capture for this take. */
  capture: Schema.optional(Schema.Boolean),
  /** v1.11: originating chat thread/draft key when captured. */
  targetKey: Schema.optional(Schema.String.check(Schema.isMaxLength(256))),
  /** v1.11: extra context keyterms (project, git branch, @-files) for live STT hints. */
  keyterms: Schema.optional(
    Schema.Array(Schema.String.check(Schema.isMaxLength(80))).check(Schema.isMaxLength(50)),
  ),
});
export type ScribeStartInput = typeof ScribeStartInput.Type;

/** v1.11 `PUT /v1/capture`: short-lived Composer capture focus lease held by Leonidas Chat. */
export const ScribeCaptureInput = Schema.Struct({
  eligible: Schema.Boolean,
  targetKey: Schema.optional(Schema.String.check(Schema.isMaxLength(256))),
  keyterms: Schema.optional(
    Schema.Array(Schema.String.check(Schema.isMaxLength(80))).check(Schema.isMaxLength(50)),
  ),
});
export type ScribeCaptureInput = typeof ScribeCaptureInput.Type;

export const ScribeStopInput = Schema.Struct({ paste: Schema.Boolean });
export type ScribeStopInput = typeof ScribeStopInput.Type;

export const ScribeCommandResult = Schema.Struct({ state: ScribeEngineState });
export type ScribeCommandResult = typeof ScribeCommandResult.Type;

/** v1.12: one take whose text is not saved yet (`GET /v1/failed`). Its audio waits for a retry. */
export const ScribeFailedTake = Schema.Struct({
  id: Schema.String,
  /** When the recording started. */
  at: Schema.String,
  durationMs: Schema.Number,
  private: Schema.Boolean,
});
export type ScribeFailedTake = typeof ScribeFailedTake.Type;

export const ScribeFailedTakes = Schema.Struct({ items: Schema.Array(ScribeFailedTake) });
export type ScribeFailedTakes = typeof ScribeFailedTakes.Type;

/** No id: the newest failed take. */
export const ScribeRetryInput = Schema.Struct({
  id: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
});
export type ScribeRetryInput = typeof ScribeRetryInput.Type;

export const ScribeListHistoryInput = Schema.Struct({
  limit: Schema.optional(Schema.Number.check(Schema.isBetween({ minimum: 1, maximum: 500 }))),
  before: Schema.optional(Schema.String.check(Schema.isMaxLength(200))),
  mode: Schema.optional(Schema.String.check(Schema.isMaxLength(40))),
});
export type ScribeListHistoryInput = typeof ScribeListHistoryInput.Type;

export const ScribeDeleteHistoryInput = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type ScribeDeleteHistoryInput = typeof ScribeDeleteHistoryInput.Type;

export const ScribeDeleteHistoryResult = Schema.Struct({ deleted: Schema.Literal(true) });
export type ScribeDeleteHistoryResult = typeof ScribeDeleteHistoryResult.Type;

/** `timeZone` is an IANA name such as `America/Phoenix`. The server falls back to its own zone. */
export const ScribeStatsInput = Schema.Struct({
  timeZone: Schema.optional(Schema.String.check(Schema.isMaxLength(64))),
});
export type ScribeStatsInput = typeof ScribeStatsInput.Type;

const ScribeCount = Schema.Struct({ key: Schema.String, count: Schema.Number });

/**
 * Computed by the server from `GET /v1/history` (port of the Python `load_insights`).
 * Days are local `YYYY-MM-DD`. `truncated` is true when more history exists than the 5,000 rows read.
 */
export const ScribeInsights = Schema.Struct({
  words: Schema.Number,
  transcripts: Schema.Number,
  daysActive: Schema.Number,
  firstDay: Schema.NullOr(Schema.String),
  lastDay: Schema.NullOr(Schema.String),
  todayWords: Schema.Number,
  todayTranscripts: Schema.Number,
  streakDays: Schema.Number,
  weekAvgWords: Schema.Number,
  weekly: Schema.Struct({
    words: Schema.Number,
    prevWords: Schema.Number,
    transcripts: Schema.Number,
    prevTranscripts: Schema.Number,
    p50: Schema.Number,
    prevP50: Schema.Number,
    topApp: Schema.String,
    days: Schema.Array(Schema.Struct({ day: Schema.String, words: Schema.Number })),
  }),
  latencySamples: Schema.Number,
  p50: Schema.Number,
  p90: Schema.Number,
  sttP50: Schema.Number,
  polishP50: Schema.Number,
  sttShare: Schema.Number,
  polishShare: Schema.Number,
  byDay: Schema.Record(Schema.String, Schema.Number),
  byMode: Schema.Array(ScribeCount),
  byApp: Schema.Array(ScribeCount),
  truncated: Schema.Boolean,
});
export type ScribeInsights = typeof ScribeInsights.Type;

/** Computed by the server from `GET /v1/history` (port of the Python `goals.compute`). */
export const ScribeGoals = Schema.Struct({
  xp: Schema.Number,
  level: Schema.Number,
  rank: Schema.String,
  levelFloor: Schema.Number,
  levelCeil: Schema.Number,
  levelFrac: Schema.Number,
  nextRank: Schema.NullOr(Schema.Struct({ level: Schema.Number, name: Schema.String })),
  today: Schema.Struct({
    day: Schema.String,
    words: Schema.Number,
    goal: Schema.Number,
    deep: Schema.Number,
    deepGoal: Schema.Number,
    xp: Schema.Number,
    dictations: Schema.Number,
  }),
  quests: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      desc: Schema.String,
      have: Schema.Number,
      need: Schema.Number,
      done: Schema.Boolean,
      xp: Schema.Number,
    }),
  ),
  questsDone: Schema.Number,
  streak: Schema.Number,
  bestStreak: Schema.Number,
  depth7d: Schema.Number,
  depthPrev: Schema.Number,
  metrics: Schema.Struct({
    dictations: Schema.Number,
    words: Schema.Number,
    longestPrompt: Schema.Number,
    bestStreak: Schema.Number,
    bestDay: Schema.Number,
    agentApps: Schema.Number,
    deepPrompts: Schema.Number,
    sweeps: Schema.Number,
  }),
  achievements: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      how: Schema.String,
      glyph: Schema.String,
      key: Schema.String,
      have: Schema.Number,
      need: Schema.Number,
      unlocked: Schema.Boolean,
    }),
  ),
  truncated: Schema.Boolean,
});
export type ScribeGoals = typeof ScribeGoals.Type;

/** Contract v1.2 `GET` and `PUT /v1/dictionary`. The engine allows at most 800 vocabulary words. */
export const ScribeDictionary = Schema.Struct({
  replacements: Schema.Array(Schema.Struct({ wrong: Schema.String, correct: Schema.String })),
  vocabulary: Schema.Array(Schema.String).check(Schema.isMaxLength(800)),
});
export type ScribeDictionary = typeof ScribeDictionary.Type;

/** A cut of text: `before + changed + after` is the text, and `changed` is the part to mark. */
const ScribeSuggestionExcerpt = Schema.Struct({
  before: Schema.String,
  changed: Schema.String,
  after: Schema.String,
});

/**
 * A run of words the engine saw polish fix in 2 or more dictations (`GET /v1/dictionary/suggestions`).
 * `example` (v1.7) comes from the newest dictation with the fix. An older engine leaves it out.
 */
export const ScribeSuggestionList = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      wrong: Schema.String,
      correct: Schema.String,
      count: Schema.Number,
      example: Schema.optional(
        Schema.Struct({ heard: ScribeSuggestionExcerpt, wrote: ScribeSuggestionExcerpt }),
      ),
    }),
  ),
});
export type ScribeSuggestionList = typeof ScribeSuggestionList.Type;

export const ScribeRejectSuggestionInput = Schema.Struct({
  wrong: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type ScribeRejectSuggestionInput = typeof ScribeRejectSuggestionInput.Type;

export const ScribeRejectSuggestionResult = Schema.Struct({ rejected: Schema.Literal(true) });
export type ScribeRejectSuggestionResult = typeof ScribeRejectSuggestionResult.Type;

const ScribeOpenSection = Schema.Record(Schema.String, Schema.Unknown);

/**
 * Contract v1.2 `GET /v1/settings`. A key never appears: `groqKey` is `{set}` only.
 * `presets`, `features` and `goals` belong to the Leonidas UI; the engine stores them as sent.
 */
export const ScribeSettings = Schema.Struct({
  sections: Schema.Struct({
    hotkeys: Schema.Struct({
      hold: Schema.Array(Schema.String),
      toggle: Schema.Array(Schema.String),
      cancel: Schema.Array(Schema.String),
      /** Off removes Scribe's key hooks. Missing means on, for an engine from before this key. */
      enabled: Schema.optionalKey(Schema.Boolean),
    }),
    audio: Schema.Struct({
      device: Schema.NullOr(Schema.String),
      maxRecordSeconds: Schema.Number,
      minRecordMs: Schema.Number,
    }),
    transcription: Schema.Struct({
      privateMode: Schema.Boolean,
      /** v1.11: stream live dictation previews into the chat composer. Missing means on. */
      livePreviewInChat: Schema.optionalKey(Schema.Boolean),
      polishEnabled: Schema.Boolean,
      polishInstructions: Schema.NullOr(Schema.String),
      /** v1.8: Clarity rewrite after the polish. Missing means an engine from before this key. */
      clarity: Schema.optionalKey(Schema.Literals(["off", "long", "always"])),
      whisperModel: Schema.String,
      whisperModelBackup: Schema.String,
      polishModel: Schema.String,
      backupPolishModel: Schema.String,
      groqKey: Schema.Struct({ set: Schema.Boolean }),
    }),
    hud: Schema.Struct({
      enabled: Schema.Boolean,
      /** Contract v1.9 overlay colors. An older engine leaves the key out. */
      theme: Schema.optionalKey(Schema.Unknown),
    }),
    presets: ScribeOpenSection,
    features: ScribeOpenSection,
    goals: ScribeOpenSection,
  }),
});
export type ScribeSettings = typeof ScribeSettings.Type;

export const ScribeSettingsSection = Schema.Literals([
  "hotkeys",
  "audio",
  "transcription",
  "hud",
  "presets",
  "features",
  "goals",
]);
export type ScribeSettingsSection = typeof ScribeSettingsSection.Type;

/** `PATCH /v1/settings`: the values merge into that one section. */
export const ScribePatchSettingsInput = Schema.Struct({
  section: ScribeSettingsSection,
  values: Schema.Record(Schema.String, Schema.Unknown),
});
export type ScribePatchSettingsInput = typeof ScribePatchSettingsInput.Type;

/** `restartRequired` is true after a model or overlay change: it applies when the engine restarts. */
export const ScribePatchSettingsResult = Schema.Struct({
  section: ScribeSettingsSection,
  values: Schema.Record(Schema.String, Schema.Unknown),
  restartRequired: Schema.Boolean,
});
export type ScribePatchSettingsResult = typeof ScribePatchSettingsResult.Type;

/** `GET /v1/devices`. `id` equals `name`; `null` in `audio.device` means the system default. */
export const ScribeDevices = Schema.Struct({
  inputs: Schema.Array(
    Schema.Struct({ id: Schema.String, name: Schema.String, default: Schema.Boolean }),
  ),
});
export type ScribeDevices = typeof ScribeDevices.Type;

export const ScribeSetGroqKeyInput = Schema.Struct({
  key: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type ScribeSetGroqKeyInput = typeof ScribeSetGroqKeyInput.Type;

/** The saved Groq key, read from the shared vault entry. Only the Copy key button asks for it. */
export const ScribeGroqKey = Schema.Struct({ key: Schema.String });
export type ScribeGroqKey = typeof ScribeGroqKey.Type;

/**
 * Meetings (engine contract v1.6): one proxy call to `/v1/meetings/<path>` on the engine.
 * The server checks the path; the reply is the engine JSON, typed in the web app.
 */
export const ScribeMeetingsInput = Schema.Struct({
  method: Schema.Literals(["GET", "POST", "PATCH", "PUT", "DELETE"]),
  /** Under `/v1/meetings`, for example `""`, `live`, `<id>/ask`. */
  path: Schema.String.check(Schema.isMaxLength(200)),
  body: Schema.optional(Schema.Unknown),
});
export type ScribeMeetingsInput = typeof ScribeMeetingsInput.Type;
export const ScribeMeetingsResult = Schema.Unknown;

/** Contract v1.10 `GET /v1/rewrite`: the presets of the desktop rewrite picker. */
export const ScribeRewritePresets = Schema.Struct({
  presets: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.String })),
});
export type ScribeRewritePresets = typeof ScribeRewritePresets.Type;

/** Contract v1.10 `POST /v1/rewrite`. The engine accepts a 64 KB body. */
export const ScribeRewriteTextInput = Schema.Struct({
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(15_000)),
  preset: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
});
export type ScribeRewriteTextInput = typeof ScribeRewriteTextInput.Type;

export const ScribeRewriteTextResult = Schema.Struct({ text: Schema.String });
export type ScribeRewriteTextResult = typeof ScribeRewriteTextResult.Type;

export const ScribeEngineErrorReason = Schema.Literals([
  "offline",
  "timeout",
  "invalid_state",
  "invalid_response",
  "bad_request",
  "not_found",
  "store_error",
  "http_error",
]);
export type ScribeEngineErrorReason = typeof ScribeEngineErrorReason.Type;

export class ScribeEngineError extends Schema.TaggedError<ScribeEngineError>()(
  "ScribeEngineError",
  {
    reason: ScribeEngineErrorReason,
    /** A plain sentence from the engine for the user (meetings routes). */
    message: Schema.optional(Schema.String),
  },
) {}
