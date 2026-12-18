import { WORDS, type WordEntry, type WordLevel } from "./words";

/** Reader level for step 1. Settings replace it in step 5. */
export const WORD_HELP_DEFAULT_LEVEL: WordLevel = "learning";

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
export const wordById = (id: string): WordEntry | undefined => BY_ID.get(id);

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
  const alternatives = [...byForm.keys()].sort((a, b) => b.length - a.length).map(escape);
  // Not inside a longer word, a path, a file name or an @mention.
  const regex = new RegExp(
    `(?<![\\p{L}\\p{N}_\\-/.@#])(${alternatives.join("|") || "(?!)"})(?:es|s)?(?![\\p{L}\\p{N}_\\-/@]|\\.[\\p{L}\\p{N}])`,
    "giu",
  );
  return { regex, byForm };
}

const matcherCache = new Map<WordLevel, WordMatcher>();
export function wordMatcherFor(level: WordLevel): WordMatcher {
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
export function rehypeWordHelp(options: { level: WordLevel }) {
  const matcher = wordMatcherFor(options.level);
  return (tree: HastNode) => markChildren(tree, matcher, new Set());
}

/** A web search for the word, phrased the way a new reader would ask. */
export const wordSearchUrl = (entry: WordEntry) =>
  `https://www.google.com/search?q=${encodeURIComponent(`what is ${entry.term} in tech`)}`;
