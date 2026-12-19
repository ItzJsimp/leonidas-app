import { describe, expect, it } from "vite-plus/test";

import {
  findWords,
  parseFoundWords,
  uncoveredText,
  wordById,
  wordMatcherFor,
} from "./wordHelp.logic";
import { isNewFinishedReply } from "./wordsAsk";

const matcher = wordMatcherFor("learning");
const answer = (words: unknown) => `Sure! ${JSON.stringify({ words })} done`;
const zebra = {
  term: "zebra index",
  plain: "A fast way to find rows.",
  example: "Add a zebra index.",
};

describe("parseFoundWords", () => {
  it("keeps a valid word with the reader's level and an ai- id", () => {
    expect(parseFoundWords(answer([zebra]), "learning", matcher)).toEqual([
      { id: "ai-zebra-index", level: "learning", ...zebra },
    ]);
  });

  it("drops bad JSON, missing fields, odd terms and words the list covers", () => {
    expect(parseFoundWords("not json", "learning", matcher)).toEqual([]);
    expect(
      parseFoundWords(
        answer([
          { term: "zebra index", plain: "" },
          { ...zebra, term: "<script>" },
          { ...zebra, term: "x".repeat(60) },
          { ...zebra, term: "API key" },
        ]),
        "learning",
        matcher,
      ),
    ).toEqual([]);
  });
});

describe("found words", () => {
  const entry = parseFoundWords(answer([zebra]), "learning", matcher)[0]!;
  const found = { [entry.id]: entry };

  it("are marked and looked up like listed words", () => {
    const withFound = wordMatcherFor("learning", found);
    expect(
      findWords("Use a zebra index here.", withFound, new Set()).map((m) => m.entry.id),
    ).toEqual(["ai-zebra-index"]);
    expect(wordById("ai-zebra-index", found)).toBe(entry);
    expect(wordMatcherFor("learning", found)).toBe(withFound);
  });

  it("leave the text a scan sends, so a second reply does not ask about them again", () => {
    const text = "Add a zebra index and an API key. `zebra` ```\ncode here\n``` Then check it.";
    const rest = uncoveredText(text, wordMatcherFor("learning", found));
    expect(rest).not.toMatch(/zebra|API key|code here/i);
    expect(rest).toContain("Then check it.");
  });
});

describe("isNewFinishedReply", () => {
  const opened = Date.parse("2026-12-18T20:00:00Z");
  it("scans a reply that finished after the page opened, never an old or streaming one", () => {
    expect(
      isNewFinishedReply({ streaming: false, updatedAt: "2026-12-18T20:01:00Z" }, opened),
    ).toBe(true);
    expect(
      isNewFinishedReply({ streaming: false, updatedAt: "2026-12-18T19:59:00Z" }, opened),
    ).toBe(false);
    expect(isNewFinishedReply({ streaming: true, updatedAt: "2026-12-18T20:01:00Z" }, opened)).toBe(
      false,
    );
  });
});
