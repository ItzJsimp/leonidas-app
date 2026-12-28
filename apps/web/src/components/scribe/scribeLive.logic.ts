import type {
  ScribeEngineProcess,
  ScribeEngineState,
  ScribeHistoryItem,
  ScribeLiveEvent,
} from "@t3tools/contracts";

/** Everything the Scribe page shows live, folded from the `scribe.subscribeEvents` stream. */
export interface ScribeLiveSnapshot {
  /** Null until the server reports the first link change. */
  readonly connected: boolean | null;
  readonly state: ScribeEngineState | null;
  readonly partial: string;
  /** Active composer capture target while listening or processing. */
  readonly captureTarget: string | null;
  /** Text of the last finished dictation; cleared when the next one starts. */
  readonly lastTranscript: string;
  /** Originating composer capture target of `lastTranscript`, if captured by Leonidas Chat. */
  readonly lastCaptureTarget: string | null;
  /** True when the engine already pasted `lastTranscript` into the focused window. */
  readonly lastPasted: boolean;
  /** Engine timestamp of `lastTranscript`, used to deduplicate commits across stream resubscribes. */
  readonly lastTranscriptAt: string | null;
  /** Monotonic counter incremented on every transcript event so identical takes still commit. */
  readonly transcriptSeq: number;
  /** Dictations saved since the page opened, newest first. */
  readonly saved: readonly ScribeHistoryItem[];
  readonly lastError: {
    readonly code: string;
    readonly message: string;
    readonly at: string;
  } | null;
  readonly process: ScribeEngineProcess | null;
}

export const SCRIBE_LIVE_LIMIT = 20;

export const INITIAL_SCRIBE_LIVE: ScribeLiveSnapshot = {
  connected: null,
  state: null,
  partial: "",
  captureTarget: null,
  lastTranscript: "",
  lastCaptureTarget: null,
  lastPasted: false,
  lastTranscriptAt: null,
  transcriptSeq: 0,
  saved: [],
  lastError: null,
  process: null,
};

export function reduceScribeLive(
  snapshot: ScribeLiveSnapshot,
  event: ScribeLiveEvent,
): ScribeLiveSnapshot {
  switch (event.type) {
    case "connection":
      return event.connected
        ? { ...snapshot, connected: true }
        : { ...snapshot, connected: false, state: null, partial: "", captureTarget: null };
    case "state": {
      const activeTake = event.state === "listening" || event.state === "processing";
      return {
        ...snapshot,
        state: event.state,
        // Keep the live preview steady while Scribe polishes in `processing` (zero blink);
        // clear on a fresh `listening` start or return to `ready`/`mic_error`.
        partial:
          event.state === "processing"
            ? snapshot.partial
            : event.state === "listening" && snapshot.state === "listening"
              ? snapshot.partial
              : "",
        captureTarget: activeTake ? (event.captureTarget ?? snapshot.captureTarget) : null,
        lastTranscript: event.state === "listening" ? "" : snapshot.lastTranscript,
        lastCaptureTarget: event.state === "listening" ? null : snapshot.lastCaptureTarget,
        lastTranscriptAt: event.state === "listening" ? null : snapshot.lastTranscriptAt,
        // A failed take returns the engine to ready. Keep its error, with the retry offer,
        // until the next take starts.
        lastError:
          event.state === "mic_error" ||
          (event.state === "ready" && snapshot.lastError?.code === "stt_error")
            ? snapshot.lastError
            : null,
      };
    }
    case "partial":
      return {
        ...snapshot,
        partial: event.text,
        captureTarget: event.captureTarget ?? snapshot.captureTarget,
      };
    case "error":
      return { ...snapshot, lastError: { code: event.code, message: event.message, at: event.at } };
    case "history":
      return {
        ...snapshot,
        saved: [event.item, ...snapshot.saved.filter((item) => item.id !== event.item.id)].slice(
          0,
          SCRIBE_LIVE_LIMIT,
        ),
      };
    case "process":
      return { ...snapshot, process: event.process };
    case "transcript":
      return {
        ...snapshot,
        partial: "",
        captureTarget: null,
        lastTranscript: event.text,
        lastCaptureTarget: event.captureTarget ?? null,
        lastPasted: event.pasted,
        lastTranscriptAt: event.at,
        transcriptSeq: snapshot.transcriptSeq + 1,
      };
  }
}

/** Live saves first, then the loaded page, with no id twice. */
export function mergeRecent(
  saved: readonly ScribeHistoryItem[],
  loaded: readonly ScribeHistoryItem[],
  limit = SCRIBE_LIVE_LIMIT,
): ScribeHistoryItem[] {
  const seen = new Set<string>();
  const out: ScribeHistoryItem[] = [];
  for (const item of [...saved, ...loaded]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
    if (out.length === limit) break;
  }
  return out;
}

export type EngineTone = "success" | "info" | "warning" | "error" | "muted";

/** The one-line engine strip on every Scribe tab. */
export function engineStrip(
  snapshot: ScribeLiveSnapshot,
  builder = false,
  enabled = true,
): {
  readonly label: string;
  readonly tone: EngineTone;
} {
  if (snapshot.connected === null) return { label: "Connecting to Scribe", tone: "muted" };
  if (!snapshot.connected)
    return { label: builder ? "Engine stopped" : "Scribe is not running", tone: "error" };
  switch (snapshot.state) {
    case "listening":
      return { label: "Listening", tone: "info" };
    case "processing":
      return { label: "Processing", tone: "info" };
    case "mic_error":
      return { label: "Microphone problem", tone: "warning" };
    case "ready":
    case null:
      return enabled ? { label: "Ready", tone: "success" } : { label: "Off", tone: "muted" };
  }
}
