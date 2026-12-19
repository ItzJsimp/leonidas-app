import type { WordEntry } from "./words";

/** Practice record for one word the reader opened. */
export interface WordPractice {
  /** Right answers in a row. A wrong answer resets it. */
  readonly streak: number;
  /** When it was last asked or opened, in ms. */
  readonly seenAt: number;
}

/** The next word to ask: opened, not known, lowest streak first, then the one seen longest ago. */
export function nextQuizWord(
  practice: Readonly<Record<string, WordPractice>>,
  known: readonly string[],
  skip?: string,
): string | null {
  let best: [string, WordPractice] | null = null;
  for (const [id, record] of Object.entries(practice)) {
    if (known.includes(id) || id === skip) continue;
    if (
      !best ||
      record.streak < best[1].streak ||
      (record.streak === best[1].streak && record.seenAt < best[1].seenAt)
    ) {
      best = [id, record];
    }
  }
  // With one word left, ask it again rather than show nothing.
  if (!best && skip && practice[skip] && !known.includes(skip)) return skip;
  return best?.[0] ?? null;
}

/** Four meanings in random order: the answer and three others, from the same level when possible. */
export function quizChoices(
  answer: WordEntry,
  words: readonly WordEntry[],
  random: () => number = Math.random,
): WordEntry[] {
  const pick = (pool: WordEntry[], count: number) => {
    const chosen: WordEntry[] = [];
    const left = [...pool];
    while (chosen.length < count && left.length > 0) {
      chosen.push(left.splice(Math.floor(random() * left.length), 1)[0]!);
    }
    return chosen;
  };
  const others = words.filter((entry) => entry.id !== answer.id);
  const sameLevel = others.filter((entry) => entry.level === answer.level);
  const wrong = pick(sameLevel, 3);
  if (wrong.length < 3) {
    wrong.push(
      ...pick(
        others.filter((entry) => !wrong.includes(entry)),
        3 - wrong.length,
      ),
    );
  }
  return pick([answer, ...wrong], 4);
}
