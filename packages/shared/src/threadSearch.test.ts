import { expect, it } from "vite-plus/test";
import {
  findThreadSearchOccurrences,
  findThreadSearchRanges,
  matchesThreadSearch,
  matchesThreadSearchFields,
  parseThreadSearch,
  splitThreadSearchTerms,
  threadSearchMoreCount,
  splitThreadSearchText,
} from "./threadSearch.ts";

it("finds non-overlapping occurrences without invalidating Unicode offsets", () => {
  expect(findThreadSearchOccurrences("Deploy the Deployment", "deploy")).toEqual([0, 11]);
  expect(findThreadSearchOccurrences("aaaa", "aa")).toEqual([0, 2]);
  expect(findThreadSearchOccurrences("İİİ needle", "needle")).toEqual([4]);
});

it("splits search text into highlighted and unhighlighted parts", () => {
  expect(splitThreadSearchText("one TWO three two", " two ")).toEqual([
    { text: "one ", highlighted: false, start: 0 },
    { text: "TWO", highlighted: true, start: 4 },
    { text: " three ", highlighted: false, start: 7 },
    { text: "two", highlighted: true, start: 14 },
  ]);
});

it("matches both Greek sigma forms without changing source offsets", () => {
  expect(findThreadSearchOccurrences("ΟΣ ος οσ", "Σ")).toEqual([1, 4, 7]);
  expect(findThreadSearchOccurrences("ΟΣ ος οσ", "ς")).toEqual([1, 4, 7]);
  expect(findThreadSearchOccurrences("İ ΟΣ", "Σ")).toEqual([3]);
});

it("parses words, quoted phrases and excluded terms", () => {
  expect(parseThreadSearch('auth "login flow" -legacy')).toEqual([
    { text: "auth", negated: false },
    { text: "login flow", negated: false },
    { text: "legacy", negated: true },
  ]);
  expect(parseThreadSearch('"auth bug')).toEqual([
    { text: "auth", negated: false },
    { text: "bug", negated: false },
  ]);
});

it("reads a search with no wanted term as one literal term", () => {
  expect(parseThreadSearch("-foo")).toEqual([{ text: "-foo", negated: false }]);
  expect(parseThreadSearch("   ")).toEqual([]);
});

it("matches every wanted term in any order and rejects excluded terms", () => {
  const terms = parseThreadSearch("auth bug -legacy");
  expect(matchesThreadSearch("A bug in the AUTH code", terms)).toBe(true);
  expect(matchesThreadSearch("only auth here", terms)).toBe(false);
  expect(matchesThreadSearch("legacy auth bug", terms)).toBe(false);
  expect(matchesThreadSearch("anything", [])).toBe(false);
});

it("highlights every wanted term and merges overlaps", () => {
  expect(splitThreadSearchTerms("bug in auth, authentication", "auth bug")).toEqual([
    { text: "bug", highlighted: true, start: 0 },
    { text: " in ", highlighted: false, start: 3 },
    { text: "auth", highlighted: true, start: 7 },
    { text: ", ", highlighted: false, start: 11 },
    { text: "auth", highlighted: true, start: 13 },
    { text: "entication", highlighted: false, start: 17 },
  ]);
  expect(splitThreadSearchTerms("plain", "zzz")).toEqual([
    { text: "plain", highlighted: false, start: 0 },
  ]);
});

it("matches words across fields but keeps a quoted phrase inside one field", () => {
  const fields = ["Fix login", "Alpha", "feature/auth", "thread-1"];
  expect(matchesThreadSearchFields(fields, parseThreadSearch("auth alpha"))).toBe(true);
  expect(matchesThreadSearchFields(fields, parseThreadSearch('"login alpha"'))).toBe(false);
  expect(matchesThreadSearchFields(fields, parseThreadSearch("-alpha login"))).toBe(false);
});

it("lets a message hit match a chat unless a field has an excluded word", () => {
  const fields = ["Legacy notes", "Alpha"];
  const terms = parseThreadSearch("bug");
  expect(matchesThreadSearchFields(fields, terms)).toBe(false);
  expect(matchesThreadSearchFields(fields, terms, true)).toBe(true);
  expect(matchesThreadSearchFields(fields, parseThreadSearch("bug -legacy"), true)).toBe(false);
});

it("counts the matching messages a result row does not show", () => {
  expect(threadSearchMoreCount({})).toBe(0);
  expect(threadSearchMoreCount({ matchCount: 1 })).toBe(0);
  expect(threadSearchMoreCount({ matchCount: 3 })).toBe(2);
  expect(threadSearchMoreCount({ matchCount: 3, secondMatch: {} })).toBe(1);
  expect(threadSearchMoreCount({ matchCount: 2, secondMatch: {} })).toBe(0);
  expect(threadSearchMoreCount({ matchCount: 5, secondMatch: {}, thirdMatch: {} })).toBe(2);
});

it("finds every word of the search, in text order", () => {
  expect(findThreadSearchRanges("Audit the skills, then audit again", "skills audit")).toEqual([
    [0, 5],
    [10, 16],
    [23, 28],
  ]);
});

it("matches a quoted phrase as one range and skips excluded words", () => {
  expect(findThreadSearchRanges("skills audit, audit skills", '"skills audit" -again')).toEqual([
    [0, 12],
  ]);
});

it("merges overlapping hits so a count matches the highlights", () => {
  expect(findThreadSearchRanges("subtask", "task subtask")).toEqual([[0, 7]]);
});
