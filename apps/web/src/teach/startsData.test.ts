import { describe, expect, it } from "vite-plus/test";

import { sanitizeUsageProperties } from "../lib/usageAnalytics/usageEvents";
import { START_PAGES, STARTS } from "./startsData";

/** The count each page has in the approved list. A page drops a start only for a reason in the report. */
const COUNTS: Record<(typeof START_PAGES)[number], number> = {
  today: 4,
  tasks: 4,
  projects: 4,
  memory: 4,
  skills: 5,
  agents: 4,
  images: 3,
  files: 3,
  mail: 1,
  scribe: 3,
  marketing: 3,
  content: 3,
  team: 2,
  accounts: 2,
  journal: 3,
};

describe("ready-made starts", () => {
  it("lists the approved number of starts for each page", () => {
    for (const page of START_PAGES) expect(STARTS[page], page).toHaveLength(COUNTS[page]);
  });

  it("gives each start a name, a line, and exactly one thing to do", () => {
    for (const page of START_PAGES) {
      const ids = new Set<string>();
      for (const start of STARTS[page]) {
        expect(start.name.trim(), `${page}/${start.id} name`).not.toBe("");
        expect(start.line.trim(), `${page}/${start.id} line`).not.toBe("");
        const things = [start.prompt, start.route, start.action].filter((x) => x !== undefined);
        expect(things, `${page}/${start.id} does one thing`).toHaveLength(1);
        expect(ids.has(start.id), `${page}/${start.id} is unique`).toBe(false);
        ids.add(start.id);
      }
    }
  });

  it("uses no em dash and no personal data in any text", () => {
    const all = JSON.stringify(STARTS);
    expect(all).not.toContain("\u2014");
    expect(all).not.toMatch(/Jake|Gersi|Simpson|D:\\|C:\\/);
  });

  it("never sends a chat by itself: every chat start only types words", () => {
    for (const page of START_PAGES) {
      for (const start of STARTS[page]) {
        if (start.prompt !== undefined) expect(start.route).toBeUndefined();
      }
    }
  });

  it("makes every start id fit the pattern that the usage events accept", () => {
    for (const page of START_PAGES) {
      for (const start of STARTS[page]) {
        expect(sanitizeUsageProperties("start_pressed", { page, start: start.id })).toEqual({
          page,
          start: start.id,
        });
      }
    }
  });

  it("counts a start press with only a page and a start from the fixed lists", () => {
    expect(
      sanitizeUsageProperties("start_pressed", { page: "tasks", start: "first-task" }),
    ).toEqual({ page: "tasks", start: "first-task" });
    expect(sanitizeUsageProperties("start_pressed", { page: "tasks", start: "my secret" })).toEqual(
      { page: "tasks" },
    );
    expect(sanitizeUsageProperties("start_pressed", { page: "/home/me", start: "x" })).toEqual({});
  });
});
