import { WORDS, type WordEntry, type WordLevel } from "./words";

const LEVEL_RANK: Record<WordLevel, number> = { new: 0, learning: 1, pro: 2 };
const ALL_CAPS = /^[A-Z0-9]{2,}$/;

export interface WordMatcher {
  readonly regex: RegExp;
  /** Lowercase form to its entry. `exact` is set for all-caps forms, which match case-exactly. */
  readonly byForm: ReadonlyMap<string, { entry: WordEntry; exact: string | null }>;
}

export interface WordMatch {
  readonly start: number;
  readonly end: number;
  readonly entry: WordEntry;
}

const BY_ID = new Map(WORDS.map((entry) => [entry.id, entry]));
/** Words the AI found, cached on this device by id. */
export type FoundWords = Readonly<Record<string, WordEntry>>;
const NO_FOUND: FoundWords = {};

export const wordById = (id: string, found: FoundWords = NO_FOUND): WordEntry | undefined =>
  BY_ID.get(id) ?? found[id];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A reader sees words at their own level and every harder level. */
export function buildWordMatcher(
  level: WordLevel,
  words: readonly WordEntry[] = WORDS,
): WordMatcher {
  const byForm = new Map<string, { entry: WordEntry; exact: string | null }>();
  for (const entry of words) {
    if (LEVEL_RANK[entry.level] < LEVEL_RANK[level]) continue;
    for (const form of [entry.term, ...(entry.forms ?? [])]) {
      byForm.set(form.toLowerCase(), { entry, exact: ALL_CAPS.test(form) ? form : null });
    }
  }
  const alternatives = [...byForm.keys()]
    .sort((a, b) => b.length - a.length)
    .map((form) => escape(form));
  // Not inside a longer word, a path, a file name or an @mention.
  const regex = new RegExp(
    `(?<![\\p{L}\\p{N}_\\-/.@#])(${alternatives.join("|") || "(?!)"})(?:es|s)?(?![\\p{L}\\p{N}_\\-/@]|\\.[\\p{L}\\p{N}])`,
    "giu",
  );
  return { regex, byForm };
}

const matcherCache = new Map<WordLevel, WordMatcher>();
let foundCache: { level: WordLevel; found: FoundWords; matcher: WordMatcher } | null = null;
/** The shipped list plus the words the AI found. The store keeps `found` stable until it changes. */
export function wordMatcherFor(level: WordLevel, found: FoundWords = NO_FOUND): WordMatcher {
  if (found !== NO_FOUND && Object.keys(found).length > 0) {
    if (foundCache?.level !== level || foundCache.found !== found) {
      foundCache = {
        level,
        found,
        matcher: buildWordMatcher(level, [...WORDS, ...Object.values(found)]),
      };
    }
    return foundCache.matcher;
  }
  let matcher = matcherCache.get(level);
  if (!matcher) {
    matcher = buildWordMatcher(level);
    matcherCache.set(level, matcher);
  }
  return matcher;
}

/** Every listed word in `text` whose id is not in `seen`. Adds each found id to `seen`. */
export function findWords(text: string, matcher: WordMatcher, seen: Set<string>): WordMatch[] {
  const found: WordMatch[] = [];
  const regex = new RegExp(matcher.regex);
  for (let match = regex.exec(text); match; match = regex.exec(text)) {
    const form = match[1] ?? "";
    const hit = matcher.byForm.get(form.toLowerCase());
    if (!hit || (hit.exact !== null && form !== hit.exact) || seen.has(hit.entry.id)) continue;
    seen.add(hit.entry.id);
    found.push({ start: match.index, end: match.index + match[0].length, entry: hit.entry });
  }
  return found;
}

type HastNode = {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

const SKIP_TAGS = new Set([
  "a",
  "abbr",
  "button",
  "code",
  "kbd",
  "math",
  "pre",
  "samp",
  "script",
  "style",
  "svg",
]);

function skips(node: HastNode): boolean {
  if (node.tagName && SKIP_TAGS.has(node.tagName)) return true;
  const className = node.properties?.className;
  return Array.isArray(className) && className.some((name) => String(name).startsWith("katex"));
}

function markChildren(parent: HastNode, matcher: WordMatcher, seen: Set<string>): void {
  const children = parent.children;
  if (!children) return;
  const next: HastNode[] = [];
  let changed = false;
  for (const child of children) {
    if (child.type === "text" && child.value) {
      const matches = findWords(child.value, matcher, seen);
      if (matches.length > 0) {
        changed = true;
        let cursor = 0;
        for (const { start, end, entry } of matches) {
          if (start > cursor) next.push({ type: "text", value: child.value.slice(cursor, start) });
          next.push({
            type: "element",
            tagName: "abbr",
            properties: { dataWordHelp: entry.id },
            children: [{ type: "text", value: child.value.slice(start, end) }],
          });
          cursor = end;
        }
        if (cursor < child.value.length)
          next.push({ type: "text", value: child.value.slice(cursor) });
        continue;
      }
    } else if (child.type === "element" && !skips(child)) {
      markChildren(child, matcher, seen);
    }
    next.push(child);
  }
  if (changed) parent.children = next;
}

/** Rehype plugin: wraps the first use of each listed word in one message in `<abbr data-word-help>`. */
export function rehypeWordHelp(options: { level: WordLevel; found?: FoundWords }) {
  const matcher = wordMatcherFor(options.level, options.found);
  return (tree: HastNode) => markChildren(tree, matcher, new Set());
}

/** A web search for the word, phrased the way a new reader would ask. */
export const wordSearchUrl = (entry: WordEntry) =>
  `https://www.google.com/search?q=${encodeURIComponent(`what is ${entry.term} in tech`)}`;

/** A scan is skipped when less than this much text is left after listed words and code. */
export const MIN_SCAN_CHARS = 80;

/** The reply without code and without words the matcher already explains. Only this goes to the AI. */
export function uncoveredText(text: string, matcher: WordMatcher): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(new RegExp(matcher.regex), " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

const FOUND_TERM = /^[\p{L}\p{N}][\p{L}\p{N} .+#'/-]{1,39}$/u;
const MAX_FOUND_TEXT = 220;
const textField = (value: unknown) =>
  typeof value === "string" && value.trim() && value.length <= MAX_FOUND_TEXT ? value.trim() : null;

/**
 * Reads AI-found words out of a model answer. Model text is untrusted: a bad entry is dropped, and a
 * word the matcher already covers is skipped. Each entry gets the reader's level.
 */
export function parseFoundWords(
  answer: string,
  level: WordLevel,
  matcher: WordMatcher,
): WordEntry[] {
  let words: unknown;
  try {
    words = (
      JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as {
        words?: unknown;
      }
    ).words;
  } catch {
    return [];
  }
  if (!Array.isArray(words)) return [];
  const entries: WordEntry[] = [];
  for (const word of words.slice(0, 5) as Array<Record<string, unknown>>) {
    const term = textField(word?.term);
    const plain = textField(word?.plain);
    const example = textField(word?.example);
    if (!term || !plain || !example || !FOUND_TERM.test(term)) continue;
    if (matcher.byForm.has(term.toLowerCase())) continue;
    const id = `ai-${term.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}`;
    if (entries.some((entry) => entry.id === id)) continue;
    entries.push({ id, term, level, plain, example });
  }
  return entries;
}
