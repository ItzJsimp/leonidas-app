/**
 * The right-time tips. Each one needs 3 repeats and a faster way:
 * - the same question on 3 days offers a scheduled job,
 * - the same message sent on 3 days offers a skill,
 * - the same files attached 3 times offers the project folder,
 * - chats started with a request that is alike as a whole, on 3 days, offer a skill.
 * Days, not sends, so a retry or a batch in one sitting never looks like a routine.
 * Texts are compared on this device by their main words, with no AI call. Only a short key of those
 * words and the days or count are saved.
 */
export interface AskedQuestion {
  readonly words: readonly string[];
  /** Local days, `YYYY-MM-DD`, newest last. No more than the number that shows the tip. */
  readonly days: readonly string[];
  /** The user said yes or "Not now". The tip for this question never comes back. */
  readonly answered?: boolean;
  /** Sends so far. Only the files tip counts this way. */
  readonly count?: number;
}

export type TipKind = "question" | "message" | "files" | "task";

export const REPEAT_DAYS = 3;
/** Room for some days of messages, or a task is forgotten before its third day. */
const MAX_QUESTIONS = 1000;
const MAX_LENGTH = 200;
/** Main words, so filler and go-ahead words do not count. */
const MIN_MESSAGE_WORDS = 3;
const MIN_TASK_WORDS = 4;
/** Not a plain word, so a question never looks like a task. */
const TASK_MARK = "#task";
/** A skill in the text, such as `$release-notes`. The user has the faster way. */
const SKILL_TOKEN = /(?:^|\s)\p{Sc}\p{L}/u;
/** How much two sets of words must overlap to be the same question. */
const SAME = 0.75;
/** The same for a task. Lower, because its name, file or client changes each time. */
const ALIKE = 0.6;

const QUESTION_START =
  /^(what|whats|how|which|who|when|where|why|can|could|do|does|did|is|are|am|any|will|show|tell|give|list|summarize|summarise|check)\b/i;

const FILLER = new Set(
  "a an and any are am at be can could did do does for from give has have how i in is it list me my of on or please s show tell that the there this to was what whats when where which who why will with would you your".split(
    " ",
  ),
);

/** Words that steer a chat but do not name a task. */
const GO_AHEAD = new Set(
  "again ahead all also but continue don done except go going good great if into just keep let lets like looks make need next no not now off ok okay one out proceed so step sure thanks them then these thing things think those up us use want we yeah yes".split(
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
  return recordDay(questions, found, words, day);
}

function recordDay(
  questions: readonly AskedQuestion[],
  found: AskedQuestion | undefined,
  words: readonly string[],
  day: string,
): RecordedQuestion {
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

/** The words that say what a request is about: no filler, go-ahead words, numbers or single letters. */
function mainWords(text: string): readonly string[] {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return [
    ...new Set(
      words.filter(
        (word) =>
          word.length > 1 && !FILLER.has(word) && !GO_AHEAD.has(word) && !/^\p{N}+$/u.test(word),
      ),
    ),
  ];
}

/** True for a plain request: not a question, not long, and not already run with a skill. */
function isPlainRequest(text: string): boolean {
  if (text.length > MAX_LENGTH * 3 || text.startsWith("/") || SKILL_TOKEN.test(text)) return false;
  return !text.endsWith("?") && !QUESTION_START.test(text);
}

/**
 * The key of a plain message, or null. Same words in the same order. A go-ahead such as "yes, continue
 * with the next step" says nothing about a task, so it has no key.
 */
export function messageKey(text: string): string | null {
  const trimmed = text.trim();
  if (!isPlainRequest(trimmed) || mainWords(trimmed).length < MIN_MESSAGE_WORDS) return null;
  return tipKey(
    trimmed
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
  );
}

/** One short key for each main word of a task, or null when the text is too vague to be one. */
export function taskWords(text: string): readonly string[] | null {
  const trimmed = text.trim();
  if (!isPlainRequest(trimmed)) return null;
  const words = mainWords(trimmed);
  return words.length >= MIN_TASK_WORDS ? words.map((word) => tipKey([word])) : null;
}

/** The key of a set of attached files, from names and sizes only. */
export function filesKey(files: ReadonlyArray<{ name: string; sizeBytes: number }>): string | null {
  return files.length === 0
    ? null
    : tipKey(files.map((file) => `${file.name.toLowerCase()}:${file.sizeBytes}`).toSorted());
}

/** Counts one more send of the same files. The third send offers the tip. */
export function recordFiles(questions: readonly AskedQuestion[], key: string): RecordedQuestion {
  const found = questions.find((entry) => entry.words[0] === "files" && entry.words[1] === key);
  const count = Math.min((found?.count ?? 0) + 1, REPEAT_DAYS);
  return keep(
    questions,
    found,
    { ...(found ?? { words: ["files", key], days: [] }), count },
    count,
  );
}

/** Counts one more day of the same message. */
export function recordMessage(
  questions: readonly AskedQuestion[],
  key: string,
  day: string,
): RecordedQuestion {
  const found = questions.find((entry) => entry.words[0] === "message" && entry.words[1] === key);
  return recordDay(questions, found, ["message", key], day);
}

/** Counts one more day of a task whose whole request is alike, not only its first words. */
export function recordTask(
  questions: readonly AskedQuestion[],
  words: readonly string[],
  day: string,
): RecordedQuestion {
  const found = questions.find(
    (entry) => entry.words[0] === TASK_MARK && overlap(entry.words.slice(1), words) >= ALIKE,
  );
  return recordDay(questions, found, [TASK_MARK, ...words], day);
}

/** The kind of a tip, from its words. A question has plain words. */
export function tipKind(words: readonly string[]): TipKind {
  if (words[0] === TASK_MARK) return "task";
  return words[0] === "message" || words[0] === "files" ? words[0] : "question";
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
