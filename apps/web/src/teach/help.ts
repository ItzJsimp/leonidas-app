// Help's plain text match over the guide records. It runs in the browser and needs no network.
import {
  GUIDES,
  fillAi,
  generalQuestions,
  guideFor,
  type Guide,
  type GuideQuestion,
} from "./guides";

const TABS = GUIDES.filter((entry) => !entry.id.startsWith("group-"));

/** The guide of the page on screen. A chat route is Chat. An unknown page has none. */
export function pageGuide(pathname: string, onChat: boolean): Guide | undefined {
  if (onChat || pathname === "/") return guideFor("chat");
  const on = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  return TABS.filter((entry) => on(entry.page) || (entry.alsoOn ?? []).some(on)).toSorted(
    (a, b) => b.page.length - a.page.length,
  )[0];
}

/** The questions Help suggests on a page. */
export function suggestions(entry: Guide | undefined): readonly GuideQuestion[] {
  return entry?.questions ?? generalQuestions(entry);
}

const FILLER = new Set(
  "a about an and are can do does for how i in is it me my of on one page should tab the this to what where you your".split(
    " ",
  ),
);

const plain = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/['’]s\b/g, " is")
    .replaceAll(/[^a-z0-9]+/g, " ")
    .trim();

const words = (text: string) =>
  new Set(
    plain(text)
      .split(" ")
      .filter((word) => word !== "" && !FILLER.has(word))
      .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word)),
  );

/** Shared words over all words, from 0 to 1. */
function overlap(a: Set<string>, b: Set<string>): number {
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared === 0 ? 0 : shared / (a.size + b.size - shared);
}

/** A loose match would answer a different question, so most of the words must agree. */
const MIN_OVERLAP = 0.6;

/**
 * The ready answer for a typed question, or null. It looks at this page's questions first, then at
 * a question that names a tab, such as "what is memory".
 */
export function findAnswer(typed: string, entry: Guide | undefined): GuideQuestion | null {
  const candidates = [
    ...suggestions(entry).map((item) => ({ key: item.question, item })),
    ...TABS.map((tab) => ({
      key: tab.name.replace("{ai}", ""),
      item: { question: tab.name, answer: tab.line },
    })),
  ];
  const exact = candidates.find(({ key }) => plain(key) === plain(typed));
  if (exact) return exact.item;
  const asked = words(typed);
  let best: GuideQuestion | null = null;
  let score = 0;
  for (const { key, item } of candidates) {
    const next = overlap(asked, words(key));
    if (next > score) [best, score] = [item, next];
  }
  return score >= MIN_OVERLAP ? best : null;
}

/** The guide text an AI gets with a question. It comes from the records, never from the page. */
export function guideText(entry: Guide | undefined): string {
  if (!entry) return "";
  return [
    entry.line,
    entry.about,
    ...entry.moves,
    ...(entry.questions ?? []).map((item) => `${item.question} ${item.answer}`),
  ]
    .filter(Boolean)
    .join("\n");
}

/** What a free AI mode sends: the question, the page the user is on and that page's guide text. */
export function freeAskInput(
  mode: "online" | "local",
  question: string,
  pageName: string,
  entry: Guide | undefined,
  ai: string | null,
) {
  return { mode, question, page: pageName, guide: fillAi(guideText(entry), ai).slice(0, 4000) };
}

/** The first message of "My AI plan": the page the user is on, its guide text and the question. */
export function planPrompt(
  question: string,
  pageName: string,
  entry: Guide | undefined,
  ai: string | null,
): string {
  return [
    "I have a question about a page of the Leonidas app.",
    `Page: ${pageName}`,
    `Guide text:\n${fillAi(guideText(entry), ai)}`,
    `Question: ${question}`,
  ].join("\n\n");
}
