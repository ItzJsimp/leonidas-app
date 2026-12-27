import type { TaskBoardTask } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { groupBySection, type TaskView } from "./taskBoard.logic";
import {
  boardDropIndex,
  buildListGroups,
  capByRecency,
  ALL_GROUPS,
  COLUMN_PAGE,
  pageColumn,
  flattenGroups,
  moveTargets,
  nextTaskId,
  projectNameFor,
  statusChangeForDrop,
  visibleTaskIds,
} from "./taskRows";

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

describe("statusChangeForDrop", () => {
  it("ignores a drop on the column the card is already in", () => {
    expect(statusChangeForDrop({ status: "todo" }, "todo")).toBeNull();
  });

  it("returns the target column's status otherwise, including done", () => {
    expect(statusChangeForDrop({ status: "in_progress" }, "done")).toBe("done");
    expect(statusChangeForDrop({ status: "parked" }, "todo")).toBe("todo");
  });
});

describe("moveTargets", () => {
  it("offers every board column except the current one", () => {
    expect(moveTargets("review")).toEqual(["todo", "in_progress", "blocked", "done"]);
    expect(moveTargets("parked")).toHaveLength(5);
  });
});

describe("boardDropIndex", () => {
  const card = { id: "b", status: "todo" } as const;
  const orderedIds = ["a", "b", "c"];
  const place = (
    target: "todo" | "review" | "done",
    over: { id: string; edge: "before" | "after" } | null,
    manual = false,
    ids: ReadonlyArray<string> = orderedIds,
  ) => boardDropIndex({ task: card, target, orderedIds: ids, over, manual });

  it("reorders inside a column under any sort", () => {
    expect(place("todo", { id: "a", edge: "before" })).toBe(0);
    expect(place("todo", { id: "c", edge: "after" })).toBe(2);
  });

  it("moves nothing when the card lands where it is", () => {
    expect(place("todo", { id: "b", edge: "before" })).toBeNull();
    expect(place("todo", { id: "a", edge: "after" })).toBeNull();
    expect(place("todo", { id: "c", edge: "before" })).toBeNull();
  });

  it("places a card from another column only under the manual sort", () => {
    expect(place("review", { id: "y", edge: "before" }, false, ["x", "y"])).toBeNull();
    expect(place("review", { id: "y", edge: "before" }, true, ["x", "y"])).toBe(1);
    expect(place("review", null, true, [])).toBe(0);
  });

  it("never orders Done, which lists its newest cards", () => {
    expect(place("done", { id: "x", edge: "after" }, true, ["x"])).toBeNull();
  });
});

describe("capByRecency", () => {
  it("keeps the most recently updated cards and counts the rest", () => {
    const tasks = [1, 5, 3, 4, 2].map((updatedAt) => ({ updatedAt }));
    const { visible, hidden } = capByRecency(tasks, 3);
    expect(visible.map((task) => task.updatedAt)).toEqual([5, 4, 3]);
    expect(hidden).toBe(2);
  });

  it("hides nothing under the limit", () => {
    expect(capByRecency([{ updatedAt: 1 }], 25)).toEqual({
      visible: [{ updatedAt: 1 }],
      hidden: 0,
    });
  });
});

describe("pageColumn", () => {
  const many = Array.from({ length: COLUMN_PAGE + 5 }, (_, index) => ({
    id: index,
    updatedAt: index,
  }));

  it("keeps an open column in order and hides the rest until Show more", () => {
    const first = pageColumn("todo", many, 0);
    expect(first.visible.map((task) => task.id).slice(0, 3)).toEqual([0, 1, 2]);
    expect(first.hidden).toBe(5);
    expect(pageColumn("todo", many, COLUMN_PAGE).hidden).toBe(0);
  });

  it("shows the newest done cards first", () => {
    const done = pageColumn("done", many, 0);
    expect(done.visible[0]?.id).toBe(COLUMN_PAGE + 4);
    expect(done.page).toBeLessThan(COLUMN_PAGE);
  });
});

describe("projectNameFor", () => {
  const names = new Map([["leonidas-code", "Leonidas"]]);

  it("uses the known project name, falls back to the card's project, and hides general", () => {
    expect(projectNameFor({ section: "leonidas-code", project: "x" }, names)).toBe("Leonidas");
    expect(projectNameFor({ section: "other", project: "Other Co" }, names)).toBe("Other Co");
    expect(projectNameFor({ section: "general", project: "General" }, names)).toBeNull();
  });
});

describe("buildListGroups", () => {
  const tasks = [
    view("a", { status: "todo" }),
    view("b", { status: "done" }),
    view("c", { status: "parked" }),
    view("d", { status: "in_progress", section: "scribe", project: "Scribe" }),
  ];

  it("groups by status with parked collapsed at the end and empty columns dropped", () => {
    const groups = buildListGroups({ tasks, sections: [], groupBy: "status" });
    expect(groups.map((group) => group.key)).toEqual([
      "status:todo",
      "status:in_progress",
      "status:done",
      "status:parked",
    ]);
    expect(groups.find((group) => group.key === "status:parked")?.defaultOpen).toBe(false);
  });

  it("groups by project section and skips empty sections", () => {
    const sections = groupBySection(tasks, [
      {
        slug: "leonidas-code",
        name: "Leonidas",
        projectId: null,
        repository: null,
        total: 0,
        open: 0,
      },
      { slug: "empty", name: "Empty", projectId: null, repository: null, total: 0, open: 0 },
    ]);
    const groups = buildListGroups({ tasks, sections, groupBy: "project" });
    expect(groups.map((group) => group.label)).toEqual(["Leonidas", "Scribe"]);
    expect(groups[0]?.openCount).toBe(1);
  });

  it("flattens groups into header and task rows, keeping only the header of a collapsed group", () => {
    const groups = buildListGroups({ tasks, sections: [], groupBy: "status" });
    const items = flattenGroups(groups, { "status:todo": false });
    expect(items.map((item) => item.key)).toEqual([
      "group:status:todo",
      "group:status:in_progress",
      "d",
      "group:status:done",
      "b",
      "group:status:parked",
    ]);
    const flat = flattenGroups(buildListGroups({ tasks, sections: [], groupBy: "none" }), {});
    expect(flat.every((item) => item.kind === "task")).toBe(true);
  });

  it("groups by state: Now, Next, Closed, each with a hint, and folds Later", () => {
    const groups = buildListGroups({ tasks, sections: [], groupBy: "state", now: 0 });
    expect(groups.map((group) => [group.label, group.count])).toEqual([
      ["Now", 1],
      ["Next", 1],
      ["Closed", 2],
    ]);
    expect(groups.every((group) => group.hint)).toBe(true);
    const nine = Array.from({ length: 9 }, (_, i) => view(`t${i}`));
    const later = buildListGroups({ tasks: nine, sections: [], groupBy: "state", now: 0 }).find(
      (group) => group.label === "Later",
    );
    expect(later?.defaultOpen).toBe(false);
  });

  it("returns one headerless group for a flat list and none when empty", () => {
    expect(buildListGroups({ tasks, sections: [], groupBy: "none" })[0]?.label).toBeNull();
    expect(buildListGroups({ tasks: [], sections: [], groupBy: "none" })).toEqual([]);
  });

  it("collapses or expands every group at once, and one group can still differ", () => {
    const groups = buildListGroups({ tasks, sections: [], groupBy: "status" });
    const shown = (overrides: Record<string, boolean>) =>
      flattenGroups(groups, overrides).filter((item) => item.kind === "task").length;
    expect(shown({ [ALL_GROUPS]: false })).toBe(0);
    expect(visibleTaskIds(groups, { [ALL_GROUPS]: true })).toEqual(["a", "d", "b", "c"]);
    expect(visibleTaskIds(groups, { [ALL_GROUPS]: false, "status:todo": true })).toEqual(["a"]);
  });

  it("groups by priority, most urgent first, empty groups dropped", () => {
    const list = [
      view("a", { priority: "low" }),
      view("b", { priority: "critical" }),
      view("c", { priority: "low" }),
    ];
    const groups = buildListGroups({ tasks: list, sections: [], groupBy: "priority" });
    expect(groups.map((group) => [group.key, group.label, group.count])).toEqual([
      ["priority:critical", "Critical", 1],
      ["priority:low", "Low", 2],
    ]);
  });

  it("groups by due week: past due, this week to Sunday, next week, later, no date", () => {
    const thursday = new Date(2026, 10, 5, 12).getTime();
    const list = [
      view("none"),
      view("later", { due: "2026-11-16" }),
      view("next", { due: "2026-11-09" }),
      view("sunday", { due: "2026-11-08" }),
      view("today", { due: "2026-11-05" }),
      view("late", { due: "2026-11-01" }),
    ];
    const groups = buildListGroups({ tasks: list, sections: [], groupBy: "due", now: thursday });
    expect(groups.map((group) => [group.label, group.tasks.map((task) => task.id)])).toEqual([
      ["Past due", ["late"]],
      ["This week", ["sunday", "today"]],
      ["Next week", ["next"]],
      ["Later", ["later"]],
      ["No due date", ["none"]],
    ]);
  });

  it("leaves collapsed groups out of keyboard navigation", () => {
    const groups = buildListGroups({ tasks, sections: [], groupBy: "status" });
    expect(visibleTaskIds(groups, {})).toEqual(["a", "d", "b"]);
    expect(visibleTaskIds(groups, { "status:parked": true, "status:todo": false })).toEqual([
      "d",
      "b",
      "c",
    ]);
  });
});

describe("nextTaskId", () => {
  const ids = ["a", "b", "c"];

  it("moves and clamps at the ends", () => {
    expect(nextTaskId(ids, "a", "ArrowDown")).toBe("b");
    expect(nextTaskId(ids, "c", "ArrowDown")).toBe("c");
    expect(nextTaskId(ids, "a", "ArrowUp")).toBe("a");
    expect(nextTaskId(ids, "b", "End")).toBe("c");
    expect(nextTaskId(ids, "b", "Home")).toBe("a");
  });

  it("starts from the matching end when nothing is selected", () => {
    expect(nextTaskId(ids, null, "ArrowDown")).toBe("a");
    expect(nextTaskId(ids, "gone", "ArrowUp")).toBe("c");
    expect(nextTaskId([], null, "ArrowDown")).toBeNull();
  });
});
