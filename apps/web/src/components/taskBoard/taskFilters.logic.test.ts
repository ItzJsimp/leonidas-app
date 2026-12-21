import { describe, expect, it } from "vite-plus/test";

import { activeFacets, summarize } from "./taskFilters.logic";
import { DEFAULT_TASKS_PREFS, activeFilterCount, parseTasksPrefs } from "./tasksPage.logic";

const names = { project: (slug: string) => slug.toUpperCase(), owner: () => "Mine" };

describe("activeFacets", () => {
  it("returns nothing when no filter is set, so the chip row stays hidden", () => {
    expect(activeFacets(DEFAULT_TASKS_PREFS, names)).toEqual([]);
  });

  it("returns one chip per set property, each with the patch that removes it", () => {
    const facets = activeFacets(
      { ...DEFAULT_TASKS_PREFS, projects: ["a", "b"], owner: "mine", statuses: ["review"] },
      names,
    );
    expect(facets.map((facet) => [facet.id, facet.value])).toEqual([
      ["project", "A, B"],
      ["owner", "Mine"],
      ["status", "In review"],
    ]);
    expect(facets[0]?.clear).toEqual({ projects: null });
  });
});

describe("summarize", () => {
  it("shows two values and a count for the rest", () => {
    expect(summarize(["a", "b", "c", "d"])).toBe("a, b +2");
    expect(summarize(["a"])).toBe("a");
  });
});

describe("project filter prefs", () => {
  it("counts as an active filter and survives a save", () => {
    const prefs = { ...DEFAULT_TASKS_PREFS, projects: ["fixture-alpha"] };
    expect(activeFilterCount(prefs, "")).toBe(1);
    expect(parseTasksPrefs(JSON.stringify(prefs)).projects).toEqual(["fixture-alpha"]);
    expect(parseTasksPrefs(JSON.stringify({ projects: [] })).projects).toBeNull();
  });
});
