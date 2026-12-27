export interface CommandProgress {
  readonly done: number;
  readonly total: number;
}

/** Output is read from the end, and only this far back, so an old count never shows. */
const LINES_READ = 5;
// `412 of 640`, `[3/12]`, `1,200/4,000`. Not a date, a path, a version or a ratio in a word.
const COUNT = /(?<![\w./:-])(\d[\d,]*)\s?(?:\/|of)\s?(\d[\d,]*)(?![\w/:-]|\.\d)/giu;
const PERCENT = /(?<![\w.])(\d{1,3})(?:\.\d+)?\s?%/gu;
// A percent alone can be a score or a load, so its line must also read as progress.
const PROGRESS_WORDS =
  /[█▓░#=]{3,}|\b(?:download|upload|receiv|resolv|extract|progress|complet|render|encod|copy|writ|build|process|install)/iu;

/** The newest "how far" that a command printed, or null when it prints none. */
export function commandProgress(output: string): CommandProgress | null {
  // A progress bar redraws one line with carriage returns.
  const lines = output.split(/[\r\n]+/u).filter((line) => line.trim().length > 0);
  for (const line of lines.slice(-LINES_READ).toReversed()) {
    for (const match of [...line.matchAll(COUNT)].toReversed()) {
      const done = Number(match[1]!.replaceAll(",", ""));
      const total = Number(match[2]!.replaceAll(",", ""));
      if (total > 1 && done <= total) return { done, total };
    }
    if (!PROGRESS_WORDS.test(line)) continue;
    const percent = Number([...line.matchAll(PERCENT)].at(-1)?.[1] ?? Number.NaN);
    if (percent <= 100) return { done: percent, total: 100 };
  }
  return null;
}
