/**
 * The right-time tip: the same question on 3 days offers a scheduled job. Questions are compared on
 * this device by their main words, with no AI call. Only those words and the days are saved.
 */
export interface AskedQuestion {
  readonly words: readonly string[];
  /** Local days, `YYYY-MM-DD`, newest last. No more than the number that shows the tip. */
  readonly days: readonly string[];
  /** The user said yes or "Not now". The tip for this question never comes back. */
  readonly answered?: boolean;
}

export const REPEAT_DAYS = 3;
const MAX_QUESTIONS = 200;
const MAX_LENGTH = 200;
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
  const entry: AskedQuestion = { ...(found ?? { words }), days };
  const next = [...questions.filter((other) => other !== found), entry];
  // Full: drop the oldest question with no answer, so a "Not now" is never forgotten.
  if (next.length > MAX_QUESTIONS) {
    const oldest = next.findIndex((other) => !other.answered);
    next.splice(Math.max(0, oldest), 1);
  }
  return {
    questions: next,
    offer: !entry.answered && entry.days.length >= REPEAT_DAYS ? entry : null,
  };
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
