/**
 * The right-time tips. Each one needs 3 repeats and a faster way:
 * - the same question on 3 days offers a scheduled job,
 * - the same message sent 3 times offers a skill,
 * - the same files attached 3 times offers the project folder,
 * - the same task started by hand 3 times (a new message with the same first 3 words) offers a skill.
 * Texts are compared on this device by their main words, with no AI call. Only a short key of those
 * words and the days or count are saved.
 */
export interface AskedQuestion {
  readonly words: readonly string[];
  /** Local days, `YYYY-MM-DD`, newest last. No more than the number that shows the tip. */
  readonly days: readonly string[];
  /** The user said yes or "Not now". The tip for this question never comes back. */
  readonly answered?: boolean;
  /** Sends so far. Only the message and files tips count this way. */
  readonly count?: number;
}

export type TipKind = "question" | "message" | "files" | "start";

export const REPEAT_DAYS = 3;
const MAX_QUESTIONS = 200;
const MAX_LENGTH = 200;
const MIN_MESSAGE_WORDS = 4;
const MIN_TASK_WORDS = 6;
const START_WORDS = 3;
/** How much two sets of words must overlap to be the same question. */
const SAME = 0.75;

const QUESTION_START =
  /^(what|whats|how|which|who|when|where|why|can|could|do|does|did|is|are|am|any|will|show|tell|give|list|summarize|summarise|check)\b/i;

const FILLER = new Set(
  "a an and any are am at be can could did do does for from give has have how i in is it list me my of on or please s show tell that the there this to was what whats when where which who why will with would you your".split(
    " ",
  ),
);

/** The main words of a short question, or null when the text is not one. */
export function questionWords(text: string): readonly string[] | null {
  const trimmed = text.trim();
  if (trimmed.length > MAX_LENGTH || trimmed.includes("\n") || trimmed.startsWith("/")) return null;
  if (!trimmed.endsWith("?") && !QUESTION_START.test(trimmed)) return null;
  const words = [
    ...new Set(
      trimmed
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word !== "" && !FILLER.has(word)),
    ),
  ].toSorted();
  return words.length >= 2 ? words : null;
}

function overlap(a: readonly string[], b: readonly string[]): number {
  const shared = a.filter((word) => b.includes(word)).length;
  return shared / (a.length + b.length - shared);
}

export interface RecordedQuestion {
  readonly questions: readonly AskedQuestion[];
  /** The question to offer a job for, or null. */
  readonly offer: AskedQuestion | null;
}

export function recordQuestion(
  questions: readonly AskedQuestion[],
  text: string,
  day: string,
): RecordedQuestion {
  const words = questionWords(text);
  if (words === null) return { questions, offer: null };
  const found = questions.find((entry) => overlap(entry.words, words) >= SAME);
  const days = found?.days.includes(day)
    ? found.days
    : [...(found?.days ?? []), day].slice(-REPEAT_DAYS);
  return keep(questions, found, { ...(found ?? { words }), days }, days.length);
}

function keep(
  questions: readonly AskedQuestion[],
  found: AskedQuestion | undefined,
  entry: AskedQuestion,
  repeats: number,
): RecordedQuestion {
  const next = [...questions.filter((other) => other !== found), entry];
  // Full: drop the oldest question with no answer, so a "Not now" is never forgotten.
  if (next.length > MAX_QUESTIONS) {
    const oldest = next.findIndex((other) => !other.answered);
    next.splice(Math.max(0, oldest), 1);
  }
  return { questions: next, offer: !entry.answered && repeats >= REPEAT_DAYS ? entry : null };
}

/** The key of a plain message that is not a question, or null. Same words in the same order. */
export function messageKey(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length > MAX_LENGTH * 3 || trimmed.startsWith("/")) return null;
  if (trimmed.endsWith("?") || QUESTION_START.test(trimmed)) return null;
  const words = trimmed
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return words.length >= MIN_MESSAGE_WORDS ? tipKey(words) : null;
}

/**
 * The key of a task done by hand, or null: a plain message of 6 or more words that is not a question,
 * from its first 3 words. At least 2 of them must be main words, so "I want to" is never a task.
 */
export function startKey(text: string): string | null {
  const trimmed = text.trim();
  if (messageKey(trimmed) === null) return null;
  const words = trimmed
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.length < MIN_TASK_WORDS) return null;
  const start = words.slice(0, START_WORDS);
  return start.filter((word) => !FILLER.has(word)).length >= 2 ? tipKey(start) : null;
}

/** True when this exact message was sent before, so its send is a repeat and not a new task. */
export function messageSeen(questions: readonly AskedQuestion[], key: string): boolean {
  return questions.some((entry) => entry.words[0] === "message" && entry.words[1] === key);
}

/** The key of a set of attached files, from names and sizes only. */
export function filesKey(files: ReadonlyArray<{ name: string; sizeBytes: number }>): string | null {
  return files.length === 0
    ? null
    : tipKey(files.map((file) => `${file.name.toLowerCase()}:${file.sizeBytes}`).toSorted());
}

/** Counts one more send of a message or a file set. The third send offers its tip. */
export function recordRepeat(
  questions: readonly AskedQuestion[],
  kind: "message" | "files" | "start",
  key: string,
): RecordedQuestion {
  const found = questions.find((entry) => entry.words[0] === kind && entry.words[1] === key);
  const count = Math.min((found?.count ?? 0) + 1, REPEAT_DAYS);
  return keep(questions, found, { ...(found ?? { words: [kind, key], days: [] }), count }, count);
}

/** The kind of a tip, from its words. A question has plain words. */
export function tipKind(words: readonly string[]): TipKind {
  return words[0] === "message" || words[0] === "files" || words[0] === "start"
    ? words[0]
    : "question";
}

/**
 * True when a tip may show now. It waits while the user types, while another teaching window is
 * open and while guidance is paused.
 */
export function tipMayShow(state: {
  readonly pending: boolean;
  readonly typing: boolean;
  readonly held: boolean;
  readonly paused: boolean;
}): boolean {
  return state.pending && !state.typing && !state.held && !state.paused;
}

export function answerQuestion(
  questions: readonly AskedQuestion[],
  words: readonly string[],
): readonly AskedQuestion[] {
  return questions.map((entry) =>
    entry.words.join(" ") === words.join(" ") ? { ...entry, answered: true } : entry,
  );
}

/** A short key for a tip's words, so the record holds no part of a message. */
export function tipKey(words: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const char of words.join(" ")) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  }
  return hash.toString(16);
}
