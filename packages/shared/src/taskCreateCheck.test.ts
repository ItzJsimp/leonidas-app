import { describe, expect, it } from "vite-plus/test";

import { checkNewCard, claimHasProbe, doneWhenClaims, doneWhenSection } from "./taskCreateCheck.ts";

const good = "## Done when\n\n- [ ] `vp test run a.test.ts` exits 0\n- [ ] The page shows 3 rows\n";

describe("checkNewCard", () => {
  it("passes when every item is testable and marks each one", () => {
    const result = checkNewCard({ title: "Add retry", description: good });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.claims.map((claim) => claim.testable)).toEqual([true, true]);
  });

  it("fails a card with no Done when section", () => {
    const result = checkNewCard({ title: "Add retry", description: "Make it better." });
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain("## Done when");
  });

  it("fails a card with one claim or more than 6", () => {
    const one = checkNewCard({ title: "t", description: "## Done when\n\n- [ ] `a` exits 0\n" });
    expect(one.errors.join(" ")).toContain("at least 2");
    const many = Array.from({ length: 7 }, (_, i) => `- [ ] \`check ${i}\` exits 0`).join("\n");
    const seven = checkNewCard({ title: "t", description: `## Done when\n\n${many}\n` });
    expect(seven.errors.join(" ")).toContain("limit is 6");
  });

  it("fails when any one item is not testable, even if most are", () => {
    const result = checkNewCard({
      title: "Speed up export",
      description: `${good}- [ ] Export feels fast\n`,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toContain("1 of 3");
    expect(result.claims.map((claim) => claim.testable)).toEqual([true, true, false]);
  });

  it("fails a task that waits for a human decision", () => {
    const result = checkNewCard({ title: "Decide the sync plan", description: good });
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toContain("request");
  });
});

describe("doneWhenClaims, claimHasProbe and doneWhenSection", () => {
  it("reads claims and stops at the next section", () => {
    const body = `${good}\n## Notes\n\n- [ ] not a claim\n`;
    expect(doneWhenClaims(body)).toEqual([
      "`vp test run a.test.ts` exits 0",
      "The page shows 3 rows",
    ]);
  });

  it("accepts a command, a file, a number or a visible result", () => {
    expect(claimHasProbe("`vp lint` exits 0")).toBe(true);
    expect(claimHasProbe("Edit src/index.ts")).toBe(true);
    expect(claimHasProbe("List has 4 rows")).toBe(true);
    expect(claimHasProbe("Dialog shows an error")).toBe(true);
    expect(claimHasProbe("Search feels faster")).toBe(false);
  });

  it("writes items back so the check reads them again", () => {
    const section = doneWhenSection(["`a` exits 0", "  ", "Page shows 3 rows"]);
    expect(doneWhenClaims(section)).toEqual(["`a` exits 0", "Page shows 3 rows"]);
    expect(doneWhenSection([" "])).toBe("");
  });
});
