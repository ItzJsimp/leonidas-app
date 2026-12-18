import { describe, expect, it } from "vite-plus/test";

import type { TaskBoardTask } from "@t3tools/contracts";

import type { TaskView } from "./taskBoard.logic";
import { activePreset, PRESETS, presetCounts, presetPrefs } from "./taskPresets.logic";
import { DEFAULT_TASKS_PREFS, type TasksPrefs } from "./tasksPage.logic";

const apply = (base: TasksPrefs, id: Parameters<typeof presetPrefs>[0]): TasksPrefs => ({
  ...base,
  ...presetPrefs(id),
});

describe("view presets", () => {
  it("offers the four tabs in order", () => {
    expect(PRESETS.map((preset) => preset.label)).toEqual([
      "All open",
      "Today",
      "In review",
      "My work",
    ]);
  });

  it("All open clears every filter a tab can set", () => {
    const messy: TasksPrefs = {
      ...DEFAULT_TASKS_PREFS,
      focus: "today",
      statuses: ["blocked"],
      priorities: ["high"],
      owner: "mine",
      sharedOnly: true,
      includeClosed: true,
      flag: "stale",
    };
    const next = apply(messy, "all-open");
    expect(next.focus).toBe("all");
    expect(next.statuses).toBeNull();
    expect(next.priorities).toBeNull();
    expect(next.owner).toBe("everyone");
    expect(next.sharedOnly).toBe(false);
    expect(next.includeClosed).toBe(false);
    expect(next.flag).toBeNull();
  });

  it("Today focuses the day, In review filters to review, My work uses the mine lens", () => {
    expect(presetPrefs("today").focus).toBe("today");
    expect(presetPrefs("in-review").statuses).toEqual(["review"]);
    expect(presetPrefs("my-work").owner).toBe("mine");
  });

  it("keeps the project scope and the view when a tab is picked", () => {
    const base: TasksPrefs = { ...DEFAULT_TASKS_PREFS, section: "leonidas-code", view: "board" };
    const next = apply(base, "in-review");
    expect(next.section).toBe("leonidas-code");
    expect(next.view).toBe("board");
  });

  it("finds the tab that matches the prefs, and none after a custom filter", () => {
    for (const { id } of PRESETS) {
      expect(activePreset(apply(DEFAULT_TASKS_PREFS, id))).toBe(id);
    }
    expect(
      activePreset({ ...apply(DEFAULT_TASKS_PREFS, "today"), priorities: ["low"] }),
    ).toBeNull();
  });

  it("matches one tab at a time", () => {
    const seen = PRESETS.map(({ id }) => activePreset(apply(DEFAULT_TASKS_PREFS, id)));
    expect(new Set(seen).size).toBe(PRESETS.length);
  });
});

function view(id: string, overrides: Partial<TaskView> = {}): TaskView {
  const base: TaskBoardTask = {
    id,
    project: "Leonidas",
    title: `Task ${id}`,
    description: "",
    status: "todo",
    priority: "medium",
    claimedBy: null,
    claimedAt: null,
    claimedAgent: null,
    completedBy: null,
    completedAt: null,
    completionSummary: null,
    createdAt: 0,
    updatedAt: 0,
    labels: [],
    source: "aios_card",
    sourceId: id,
    sourceFile: `${id}.md`,
    issueUrl: null,
    history: [],
  };
  return { ...base, origin: "local", section: "leonidas-code", ...overrides };
}

describe("presetCounts", () => {
  const now = new Date(2026, 10, 5, 12).getTime();
  const tasks = [
    view("a", { claimedBy: "Jake", due: "2026-11-05" }),
    view("b", { status: "review", claimedBy: "Jake" }),
    view("c", { status: "review", section: "scribe" }),
    view("d", { status: "done", claimedBy: "Jake", due: "2026-11-05" }),
    view("e", { due: "2026-11-01", section: "scribe" }),
  ];

  it("counts open cards per tab, closed cards never", () => {
    expect(presetCounts(tasks, { section: null, viewer: "Jake", team: [], now })).toEqual({
      "all-open": 4,
      today: 2,
      "in-review": 2,
      "my-work": 2,
    });
  });

  it("follows the selected project", () => {
    expect(presetCounts(tasks, { section: "scribe", viewer: "Jake", team: [], now })).toEqual({
      "all-open": 2,
      today: 1,
      "in-review": 1,
      "my-work": 0,
    });
  });
});
