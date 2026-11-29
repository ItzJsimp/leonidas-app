/** Meetings as the engine returns them (contract v1.6). Every reader below tolerates missing fields. */
export interface MeetingSummary {
  readonly id: string;
  readonly title: string;
  readonly started: string;
  readonly durationMs: number;
  readonly state: "recording" | "processing" | "transcribing" | "done" | "failed";
  readonly app: string | null;
  readonly people: readonly string[];
  readonly pinned: boolean;
  readonly imported: boolean;
  readonly hasTranscript: boolean;
  readonly hasAudio: boolean;
  readonly audioDeletesAt: string | null;
  readonly notesState: "working" | "done" | "failed" | null;
  readonly notesError: string | null;
  readonly transcribeError: string | null;
  readonly template: string;
}

export interface MeetingTemplate {
  readonly id: string;
  readonly name: string;
}

export interface MeetingSegment {
  readonly speaker: string;
  readonly t0: number;
  /** End of the line, when the engine saved it. */
  readonly t1?: number;
  /** Which recording holds the line: the mic, or the call audio. */
  readonly track?: "me" | "them";
  readonly text: string;
}

export interface MeetingNote {
  readonly summary: readonly string[];
  readonly decisions: readonly string[];
  readonly actionItems: readonly string[];
  readonly openQuestions: readonly string[];
}

export interface MeetingDetail {
  readonly meeting: MeetingSummary;
  readonly segments: readonly MeetingSegment[];
  readonly note: MeetingNote;
  readonly folder: string;
}

const STATES = ["recording", "processing", "transcribing", "done", "failed"] as const;

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

function parseSummary(raw: unknown): MeetingSummary | null {
  const row = record(raw);
  const id = text(row.id);
  if (id === "") return null;
  const state = STATES.find((candidate) => candidate === row.state) ?? "done";
  const notes = row.notesState;
  return {
    id,
    title: text(row.title) || "Untitled meeting",
    started: text(row.started),
    durationMs: typeof row.durationMs === "number" ? row.durationMs : 0,
    state,
    app: textOrNull(row.app),
    people: list(row.people).filter((person): person is string => typeof person === "string"),
    pinned: row.pinned === true,
    imported: row.imported === true,
    hasTranscript: row.hasTranscript === true,
    hasAudio: row.hasAudio === true,
    audioDeletesAt: textOrNull(row.audioDeletesAt),
    notesState: notes === "working" || notes === "done" || notes === "failed" ? notes : null,
    notesError: textOrNull(row.notesError),
    transcribeError: textOrNull(row.transcribeError),
    template: textOrNull(row.template) ?? "default",
  };
}

export function parseMeetingList(raw: unknown): readonly MeetingSummary[] {
  return list(record(raw).items).flatMap((item) => parseSummary(item) ?? []);
}

export function parseMeetingTemplates(raw: unknown): readonly MeetingTemplate[] {
  const seen = new Set<string>();
  return list(record(raw).items).flatMap((value) => {
    const row = record(value);
    const id = text(row.id).trim();
    const name = text(row.name).trim();
    if (id === "" || name === "" || seen.has(id)) return [];
    seen.add(id);
    return [{ id, name }];
  });
}

/** A note line is a string, or an object with a `text` (decision) or `task` and `owner` (action). */
const noteLine = (value: unknown): string => {
  if (typeof value === "string") return value.trim();
  const row = record(value);
  const task = text(row.task) || text(row.text);
  const owner = text(row.owner);
  return owner !== "" && task !== "" ? `${owner}: ${task}` : task.trim();
};
const noteLines = (value: unknown): readonly string[] =>
  list(value)
    .map(noteLine)
    .filter((line) => line !== "");

export function parseMeetingDetail(raw: unknown): MeetingDetail | null {
  const row = record(raw);
  const meeting = parseSummary(row);
  if (meeting === null) return null;
  const note = record(row.note);
  return {
    meeting,
    folder: text(row.folder),
    note: {
      summary: noteLines(note.summary),
      decisions: noteLines(note.decisions),
      actionItems: noteLines(note.action_items),
      openQuestions: noteLines(note.open_questions),
    },
    segments: list(row.transcript).flatMap((segment) => {
      const item = record(segment);
      const body = text(item.text).trim();
      if (body === "") return [];
      return [
        {
          speaker: text(item.speaker_key) || "Speaker",
          t0: typeof item.t0 === "number" ? item.t0 : 0,
          ...(typeof item.t1 === "number" ? { t1: item.t1 } : {}),
          ...(item.track === "me" || item.track === "them" ? { track: item.track } : {}),
          text: body,
        },
      ];
    }),
  };
}

/** Overlap lines name two people ("Jake + Gersi"); each part is its own speaker. */
export const speakerParts = (speaker: string): readonly string[] => speaker.split(" + ");

/** Every speaker once, in the order they first talk. */
export function speakerNames(segments: readonly MeetingSegment[]): readonly string[] {
  const names = new Set<string>();
  for (const segment of segments) for (const part of speakerParts(segment.speaker)) names.add(part);
  return [...names];
}

/** Lines whose text or speaker contains the query, ignoring case. An empty query keeps all. */
export function filterSegments(
  segments: readonly MeetingSegment[],
  query: string,
): readonly MeetingSegment[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return segments;
  return segments.filter(
    (segment) =>
      segment.text.toLowerCase().includes(needle) || segment.speaker.toLowerCase().includes(needle),
  );
}

/** Consecutive segments from one speaker read as one paragraph. */
export function mergeSegments(segments: readonly MeetingSegment[]): readonly MeetingSegment[] {
  const merged: MeetingSegment[] = [];
  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (last !== undefined && last.speaker === segment.speaker) {
      merged[merged.length - 1] = {
        ...last,
        ...(segment.t1 !== undefined ? { t1: segment.t1 } : {}),
        text: `${last.text} ${segment.text}`,
      };
    } else {
      merged.push(segment);
    }
  }
  return merged;
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const pad = (value: number) => String(value).padStart(2, "0");
  const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

export function formatLength(durationMs: number): string {
  const minutes = Math.round(durationMs / 60_000);
  if (minutes < 1) return "Under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}

export function formatWhen(started: string): string {
  const time = Date.parse(started);
  if (Number.isNaN(time)) return "";
  return new Date(time).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const WEEK_MS = 7 * 86_400_000;

/** List heading for a meeting: "This week", else its month (with the year when it is not this year). */
function groupLabel(started: string, now: Date): string {
  const time = Date.parse(started);
  if (Number.isNaN(time)) return "Earlier";
  if (now.getTime() - time < WEEK_MS) return "This week";
  const date = new Date(time);
  const month = date.toLocaleString(undefined, { month: "long" });
  return date.getFullYear() === now.getFullYear() ? month : `${month} ${date.getFullYear()}`;
}

/** Runs of the list (newest first) that share a heading. */
export function groupMeetings(
  items: readonly MeetingSummary[],
  now: Date = new Date(),
): readonly { readonly label: string; readonly items: readonly MeetingSummary[] }[] {
  const groups: { label: string; items: MeetingSummary[] }[] = [];
  for (const item of items) {
    const label = groupLabel(item.started, now);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

export function formatDay(started: string): string {
  const time = Date.parse(started);
  if (Number.isNaN(time)) return "";
  return new Date(time).toLocaleString(undefined, { month: "short", day: "numeric" });
}

export type MeetingFilter = "discord" | "kept" | "missing";

export function filterMeetings(
  items: readonly MeetingSummary[],
  query: string,
  filters: readonly MeetingFilter[] = [],
): readonly MeetingSummary[] {
  const needle = query.trim().toLowerCase();
  if (needle === "" && filters.length === 0) return items;
  return items.filter(
    (item) =>
      filters.every((filter) =>
        filter === "discord"
          ? (item.app ?? "").toLowerCase().includes("discord")
          : filter === "kept"
            ? item.pinned
            : !item.hasTranscript,
      ) &&
      (needle === "" ||
        [item.title, item.app ?? "", ...item.people].some((part) =>
          part.toLowerCase().includes(needle),
        )),
  );
}

/** True while the engine still works on the meeting, so the list keeps refreshing. */
export function isBusy(item: MeetingSummary): boolean {
  return (
    item.state === "recording" ||
    item.state === "processing" ||
    item.state === "transcribing" ||
    item.notesState === "working"
  );
}

export function stateLabel(item: MeetingSummary): string | null {
  if (item.state === "recording") return "Recording";
  if (item.state === "processing") return "Processing";
  if (item.state === "transcribing") return "Transcribing";
  if (item.state === "failed") return "Failed";
  if (item.notesState === "working") return "Writing notes";
  return null;
}

/** The whole meeting as Markdown: notes on top, transcript below. */
export function meetingMarkdown(detail: MeetingDetail): string {
  const { meeting, note } = detail;
  const out = [`# ${meeting.title}`, ""];
  const meta = [formatWhen(meeting.started), formatLength(meeting.durationMs), ...meeting.people]
    .filter((part) => part !== "")
    .join(" · ");
  if (meta !== "") out.push(meta, "");
  const section = (title: string, lines: readonly string[]) => {
    if (lines.length > 0) out.push(`## ${title}`, "", ...lines.map((line) => `- ${line}`), "");
  };
  section("Summary", note.summary);
  section("Decisions", note.decisions);
  section("Action items", note.actionItems);
  section("Open questions", note.openQuestions);
  const segments = mergeSegments(detail.segments);
  if (segments.length > 0) {
    out.push("## Transcript", "");
    for (const segment of segments) {
      out.push(`**${segment.speaker}** (${formatClock(segment.t0)}): ${segment.text}`, "");
    }
  }
  return `${out.join("\n").trimEnd()}\n`;
}

/** One line to hand an agent so it can read the meeting. */
export function agentMention(detail: MeetingDetail): string {
  return `Read the meeting "${detail.meeting.title}" (${formatWhen(detail.meeting.started)}) in ${detail.folder}`;
}

export interface MeetingLive {
  readonly recording: boolean;
  readonly phase: "armed" | "recording" | "finishing" | "done" | null;
  /** Replay buffer only: minutes it keeps, and how full it is (0 to 100). */
  readonly windowMin: number;
  readonly fillPct: number;
  readonly elapsedMs: number;
  /** The engine is not keeping audio. The timer waits. */
  readonly paused: boolean;
  readonly levels: { readonly me: number; readonly them: number };
  readonly segments: readonly MeetingSegment[];
  readonly pending: number;
  readonly failed: number;
  readonly notices: readonly string[];
}

const clamp01 = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

export function parseLive(raw: unknown): MeetingLive {
  const row = record(raw);
  const levels = record(row.levels);
  const phase =
    row.phase === "armed" ||
    row.phase === "recording" ||
    row.phase === "finishing" ||
    row.phase === "done"
      ? row.phase
      : null;
  return {
    recording: row.recording === true,
    phase,
    windowMin: typeof row.windowS === "number" ? Math.round(row.windowS / 60) : 0,
    fillPct: Math.round(clamp01(row.fill) * 100),
    elapsedMs: typeof row.elapsedMs === "number" ? row.elapsedMs : 0,
    paused: row.paused === true,
    levels: { me: clamp01(levels.me), them: clamp01(levels.them) },
    segments: list(row.segments).flatMap((segment) => {
      const item = record(segment);
      const body = text(item.text).trim();
      return body === ""
        ? []
        : [
            {
              speaker: text(item.speaker_key) || (item.track === "them" ? "Them" : "Me"),
              t0: typeof item.t0 === "number" ? item.t0 : 0,
              text: body,
            },
          ];
    }),
    pending: typeof row.pending === "number" ? row.pending : 0,
    failed: typeof row.failed === "number" ? row.failed : 0,
    notices: list(row.notices).filter((notice): notice is string => typeof notice === "string"),
  };
}

/** The call app that uses the mic now, or null. */
export function parseDetect(raw: unknown): string | null {
  return textOrNull(record(raw).app);
}

export interface AudioDevice {
  readonly id: string;
  readonly name: string;
  readonly default: boolean;
}

export interface AudioApp {
  readonly name: string;
  readonly playing: boolean;
}

/** What the engine can record now (`GET sources`). */
export interface AudioSources {
  readonly mics: readonly AudioDevice[];
  readonly outputs: readonly AudioDevice[];
  readonly apps: readonly AudioApp[];
  /** True when Windows can record one app alone (Windows 11, build 20348 or later). */
  readonly perApp: boolean;
}

export const NO_SOURCES: AudioSources = { mics: [], outputs: [], apps: [], perApp: false };

const devices = (value: unknown): readonly AudioDevice[] =>
  list(value).flatMap((raw) => {
    const row = record(raw);
    const id = text(row.id);
    return id === "" ? [] : [{ id, name: text(row.name) || id, default: row.default === true }];
  });

export function parseSources(raw: unknown): AudioSources {
  const row = record(raw);
  const seen = new Set<string>();
  return {
    mics: devices(row.mics),
    outputs: devices(row.outputs),
    apps: list(row.apps).flatMap((value) => {
      const app = record(value);
      const name = text(app.name).trim();
      if (name === "" || seen.has(name)) return [];
      seen.add(name);
      return [{ name, playing: app.playing === true }];
    }),
    perApp: row.perApp === true,
  };
}

/** The audio the user picked. Kept in the web app, so the next meeting starts the same way. */
export interface AudioChoice {
  /** A mic id, or null for the system default. */
  readonly mic: string | null;
  /** A speaker id for all computer audio, or null for the system default. */
  readonly output: string | null;
  /** App names to record. The detected call app is added when a meeting starts. */
  readonly apps: readonly string[];
  /** The user chose all computer audio on purpose. */
  readonly all: boolean;
}

export const DEFAULT_CHOICE: AudioChoice = { mic: null, output: null, apps: [], all: false };

const CHOICE_KEY = "leonidas.meetings.audio";

export function parseChoice(raw: string | null): AudioChoice {
  try {
    const row = record(raw === null ? null : JSON.parse(raw));
    return {
      mic: textOrNull(row.mic),
      output: textOrNull(row.output),
      apps: list(row.apps).filter((app): app is string => typeof app === "string" && app !== ""),
      all: row.all === true,
    };
  } catch {
    return DEFAULT_CHOICE;
  }
}

export function loadChoice(): AudioChoice {
  try {
    return parseChoice(localStorage.getItem(CHOICE_KEY));
  } catch {
    return DEFAULT_CHOICE;
  }
}

export function saveChoice(choice: AudioChoice): void {
  try {
    localStorage.setItem(CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Private mode or a full disk: the choice lasts until the page closes.
  }
}

/** Apps a new meeting records: the user's apps plus the call app that uses the mic now. */
export function chosenApps(
  choice: AudioChoice,
  detected: string | null,
  sources: AudioSources,
): readonly string[] {
  if (choice.all || !sources.perApp) return [];
  const apps =
    detected !== null && !choice.apps.includes(detected) ? [...choice.apps, detected] : choice.apps;
  return apps;
}

/**
 * The body for `POST start`. No chosen apps means all computer audio, as before. A saved mic or
 * speaker that is no longer plugged in is left out, so the system default takes over.
 */
export function startBody(
  choice: AudioChoice,
  detected: string | null,
  sources: AudioSources,
): Record<string, unknown> {
  const apps = chosenApps(choice, detected, sources);
  const known = (id: string | null, from: readonly AudioDevice[]) =>
    id !== null && from.some((device) => device.id === id) ? id : null;
  const mic = known(choice.mic, sources.mics);
  const output = apps.length === 0 ? known(choice.output, sources.outputs) : null;
  return {
    ...(mic === null ? {} : { mic }),
    ...(output === null ? {} : { output }),
    ...(apps.length === 0 ? {} : { apps }),
  };
}

/** One line for the button that opens the audio panel. */
export function audioSummary(
  choice: AudioChoice,
  detected: string | null,
  sources: AudioSources,
): string {
  const apps = chosenApps(choice, detected, sources);
  const mic = sources.mics.find((device) => device.id === choice.mic);
  return `${mic?.name ?? "Default mic"} + ${apps.length === 0 ? "all computer audio" : apps.join(", ")}`;
}

export interface DiscordStatus {
  readonly configured: boolean;
  readonly connected: boolean;
  readonly user: string | null;
}

export type BufferMode = "off" | "ask" | "always";

export interface BufferPrefs {
  readonly mode: BufferMode;
  readonly windowMin: number;
}

/** The replay buffer setting. Anything unreadable falls back to the engine default: ask, 30 min. */
export function parseBufferPrefs(raw: unknown): BufferPrefs {
  const row = record(raw);
  const mode = row.mode === "off" || row.mode === "always" ? row.mode : "ask";
  const windowMin = typeof row.windowMin === "number" && row.windowMin >= 1 ? row.windowMin : 30;
  return { mode, windowMin };
}

export function parseDiscord(raw: unknown): DiscordStatus {
  const row = record(raw);
  const user = record(row.user);
  return {
    configured: row.configured === true,
    connected: row.connected === true,
    user: textOrNull(user.username) ?? textOrNull(user.name) ?? textOrNull(row.user),
  };
}

/** The clock for a running meeting, from the engine's elapsed time. */
export function elapsedLabel(elapsedMs: number): string {
  return formatClock(elapsedMs / 1000);
}

/** The newest lines for the live view, so a long call does not grow the page. */
export function liveTail(live: MeetingLive, count: number): readonly MeetingSegment[] {
  return mergeSegments(live.segments).slice(-count);
}

/** The part of a line the play button plays. A line without an end plays 15 s; none runs past 60 s. */
export function clipRange(segment: MeetingSegment): { from: number; to: number } {
  const to = segment.t1 !== undefined && segment.t1 > segment.t0 ? segment.t1 : segment.t0 + 15;
  return { from: segment.t0, to: Math.min(to, segment.t0 + 60) };
}

/** Plain bytes from the clip's base64, for an audio element. */
export function wavBlob(base64: string): Blob {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: "audio/wav" });
}
