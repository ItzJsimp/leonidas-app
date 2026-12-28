import { describe, expect, it } from "vite-plus/test";
import { avoidTerms, findPatternHits, findTermHits } from "./check-avoid-terms.ts";

const CONTEXT = [
  "### Agents & board",
  "**Agent**:",
  "x",
  "_Avoid_: subagent (in UI text), worker, bot",
  "**Duty**:",
  "_Avoid_: lane, job, cron, shift",
  "### Next",
  "_Avoid_: other",
].join("\n");

const diff = (file: string, line: string) => `+++ b/${file}\n@@ -0,0 +1 @@\n+${line}\n`;

describe("avoidTerms", () => {
  it("reads the section, drops notes and common words", () => {
    expect(avoidTerms(CONTEXT)).toEqual(["subagent", "worker", "lane", "cron"]);
  });
});

describe("findTermHits", () => {
  const terms = avoidTerms(CONTEXT);
  it("flags an avoid term in a UI string", () => {
    const hits = findTermHits(diff("apps/web/src/a/B.tsx", "  <p>Start a worker now</p>"), terms);
    expect(hits).toEqual([{ file: "apps/web/src/a/B.tsx", line: 1, term: "worker" }]);
  });
  it("ignores code identifiers, tests and other files", () => {
    expect(findTermHits(diff("apps/web/src/a/B.tsx", "  const worker = 1;"), terms)).toEqual([]);
    expect(
      findTermHits(diff("apps/web/src/a/B.test.tsx", "  <p>Start a worker</p>"), terms),
    ).toEqual([]);
    expect(findTermHits(diff("apps/server/src/a.ts", '  "a worker here"'), terms)).toEqual([]);
  });
});

describe("findPatternHits", () => {
  const hits = (file: string, line: string) => findPatternHits(diff(file, line)).length;
  it.each([
    "  Turn it on &mdash; you can turn it off later.",
    "  <p>Lines 3 – 5</p>",
    '  title: "It’s now active.",',
    "  <p>No match for &ldquo;x&rdquo;</p>",
    '  hint: "Open Settings → Code.",',
  ])("flags %s", (line) => {
    expect(hits("apps/web/src/a/B.tsx", line)).toBe(1);
    expect(hits("apps/web/src/a/b.logic.ts", line)).toBe(1);
  });
  it.each([
    "  // A comment – not UI text",
    "  const x = 1; // trailing – comment",
    "  {/* Settings → Capture */}",
    '  text.replaceAll("“", " "); // allow-text-pattern: cleans pasted text',
    '  hint: "Open Settings > Code. It\'s "on".",',
    '  label: "Compacted 899K → 19K tokens",',
  ])("ignores %s", (line) => {
    expect(hits("apps/web/src/a/B.tsx", line)).toBe(0);
  });
  it("ignores tests and files outside the web app", () => {
    expect(hits("apps/web/src/a/B.test.tsx", '  "a – b"')).toBe(0);
    expect(hits("apps/server/src/a.ts", '  "a – b"')).toBe(0);
  });
});
