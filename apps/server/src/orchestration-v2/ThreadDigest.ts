/**
 * Pure helpers for the rolling thread digest: remove secrets, turn messages into plain text, and
 * write the prompt a free model uses to fold new turns into the previous digest.
 */

import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const SECRET_REMOVED = "[secret removed]";

const SECRET_PATTERNS: ReadonlyArray<RegExp> = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/g,
  // key=value and key: value pairs whose name says secret, with any prefix such as OPENROUTER_.
  /\b[\w-]*(?:api[_-]?key|token|secret|password|passwd)[\w-]*\s*[:=]\s*["']?[^\s"']{8,}/gi,
];

export function stripSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((out, pattern) => out.replace(pattern, SECRET_REMOVED), text);
}

export interface DigestMessage {
  readonly role: string;
  readonly text: string;
}

const MAX_MESSAGE_CHARS = 4_000;

function clip(text: string): string {
  if (text.length <= MAX_MESSAGE_CHARS) return text;
  const half = MAX_MESSAGE_CHARS / 2;
  return `${text.slice(0, half)}\n[...cut...]\n${text.slice(-half)}`;
}

/** Plain text of the messages, secrets removed, each message clipped to its head and tail. */
export function renderTurns(messages: ReadonlyArray<DigestMessage>): string {
  return messages
    .filter((message) => message.text.trim() !== "")
    .map(
      (message) =>
        `${message.role === "user" ? "User" : "Assistant"}: ${clip(stripSecrets(message.text.trim()))}`,
    )
    .join("\n\n");
}

export const DIGEST_MAX_WORDS = 1_500;

export function buildDigestPrompt(input: {
  readonly previous: string | null;
  readonly newTurns: string;
}): string {
  return [
    "You keep a running digest of a coding chat between a user and an AI assistant.",
    `Merge the new turns into the previous digest. Write at most ${DIGEST_MAX_WORDS} words.`,
    "Keep: the goal, decisions with their reasons, files and paths changed, commands run and their results, open questions, the next step, and the user's stated preferences.",
    "Drop: greetings, repeats and dead ends that no longer matter. Never invent a fact.",
    "Reply with the digest only.",
    "",
    "PREVIOUS DIGEST:",
    input.previous?.trim() || "(none yet)",
    "",
    "NEW TURNS:",
    input.newTurns,
  ].join("\n");
}

const EXTRACTIVE_MAX_CHARS = 8_000;

/** Digest without a model: the previous digest plus the new turns, cut to the newest part. */
export function extractiveDigest(input: {
  readonly previous: string | null;
  readonly newTurns: string;
}): string {
  const joined = [input.previous?.trim(), input.newTurns].filter(Boolean).join("\n\n");
  return joined.length <= EXTRACTIVE_MAX_CHARS ? joined : joined.slice(-EXTRACTIVE_MAX_CHARS);
}

/** Sliding window caps for free engines, whose limits are small. */
export function makeCallLimiter(perMinute: number, perDay: number) {
  const stamps: number[] = [];
  return (nowMs: number): boolean => {
    while (stamps.length > 0 && nowMs - stamps[0]! >= 86_400_000) stamps.shift();
    const lastMinute = stamps.filter((stamp) => nowMs - stamp < 60_000).length;
    if (lastMinute >= perMinute || stamps.length >= perDay) return false;
    stamps.push(nowMs);
    return true;
  };
}

export interface DigestState {
  readonly interactionMode: string;
  readonly runtimeMode: string;
  readonly todos: ReadonlyArray<{ readonly text: string; readonly status: string }>;
  readonly pendingRequests: ReadonlyArray<string>;
  readonly backgroundTasks: ReadonlyArray<string>;
  readonly changedFiles: ReadonlyArray<string>;
}

const MAX_STATE_ITEMS = 50;

/** The thread state a restarted provider session loses: plan mode, todos, approvals, shells, files. */
export function buildDigestState(input: {
  readonly interactionMode: string;
  readonly runtimeMode: string;
  readonly todos: DigestState["todos"];
  readonly pendingRequestKinds: ReadonlyArray<string>;
  readonly backgroundTasks: ReadonlyArray<{
    readonly kind: string;
    readonly description?: string | undefined;
  }>;
  readonly changedFiles: ReadonlyArray<string>;
}): DigestState {
  return {
    interactionMode: input.interactionMode,
    runtimeMode: input.runtimeMode,
    todos: input.todos.slice(0, MAX_STATE_ITEMS),
    pendingRequests: input.pendingRequestKinds.slice(0, MAX_STATE_ITEMS),
    backgroundTasks: input.backgroundTasks
      .map((task) => (task.description ? `${task.kind}: ${task.description}` : task.kind))
      .slice(0, MAX_STATE_ITEMS),
    changedFiles: [...new Set(input.changedFiles)].slice(-MAX_STATE_ITEMS),
  };
}

/** About 20K tokens of text at 4 characters each. */
export const TAIL_MAX_CHARS = 80_000;

/** The newest turns word for word, whole messages only, up to the character budget. */
export function tailTurns(
  messages: ReadonlyArray<DigestMessage>,
  maxChars: number = TAIL_MAX_CHARS,
): string {
  const kept: string[] = [];
  let used = 0;
  for (const message of messages.toReversed()) {
    const text = renderTurns([message]);
    if (text === "") continue;
    if (used + text.length > maxChars && kept.length > 0) break;
    kept.push(text);
    used += text.length + 2;
  }
  return kept.toReversed().join("\n\n");
}

/** Seed budget for a light fork, up from the default handoff cap. */
export const LIGHT_FORK_TOKEN_CAP = 40_000;

const DigestStateSchema = Schema.Struct({
  interactionMode: Schema.String,
  runtimeMode: Schema.String,
  todos: Schema.Array(Schema.Struct({ text: Schema.String, status: Schema.String })),
  pendingRequests: Schema.Array(Schema.String),
  backgroundTasks: Schema.Array(Schema.String),
  changedFiles: Schema.Array(Schema.String),
});

/** Reads the stored state block. Returns null when the text is missing or from an older shape. */
export function decodeDigestState(stateJson: string | null | undefined): DigestState | null {
  if (!stateJson) return null;
  return Option.getOrNull(
    Schema.decodeUnknownOption(Schema.fromJsonString(DigestStateSchema))(stateJson),
  );
}

/** Text placed before the recent turns when a light fork restarts the provider session. */
export function buildLightSeedPreface(input: {
  readonly sourceThreadId: string;
  readonly digest: string | null;
  readonly state: DigestState | null;
}): string {
  const lines = [
    `This chat continues thread ${input.sourceThreadId} after its prompt cache expired. Only the newest turns are replayed below.`,
    `For an exact fact from an older turn, call the leo_thread_log_search tool with threadId "${input.sourceThreadId}", then leo_thread_read.`,
  ];
  if (input.digest?.trim()) lines.push("", "Digest of older turns:", input.digest.trim());
  const state = input.state;
  if (state) {
    lines.push(
      "",
      "State when the thread stopped:",
      `- Mode: ${state.interactionMode}, ${state.runtimeMode}`,
    );
    if (state.todos.length > 0)
      lines.push(
        `- Todos: ${state.todos.map((todo) => `[${todo.status}] ${todo.text}`).join("; ")}`,
      );
    if (state.pendingRequests.length > 0)
      lines.push(`- Waiting for an answer: ${state.pendingRequests.join(", ")}`);
    if (state.backgroundTasks.length > 0)
      lines.push(
        `- Background work did not survive the restart: ${state.backgroundTasks.join("; ")}`,
      );
    if (state.changedFiles.length > 0)
      lines.push(
        `- Files changed: ${state.changedFiles.join(", ")}. Read a file again before you edit it.`,
      );
  }
  return lines.join("\n");
}
