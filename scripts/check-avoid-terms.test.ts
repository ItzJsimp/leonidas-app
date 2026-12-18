import { describe, expect, it } from "vite-plus/test";
import { avoidTerms, findTermHits } from "./check-avoid-terms.ts";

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
