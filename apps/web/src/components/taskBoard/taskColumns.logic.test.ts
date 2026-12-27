import { describe, expect, it } from "vite-plus/test";

import {
  ALL_COLUMNS,
  COLUMN_MAX,
  COLUMN_MIN,
  DEFAULT_LAYOUT,
  fitColumns,
  gridTemplate,
  maxWidthFor,
  moveColumn,
  neighbor,
  orderColumns,
  parseColumns,
  parseLayouts,
  resizeColumn,
  rowLayoutFor,
  toggleColumn,
  widthOf,
  withColumns,
} from "./taskColumns.logic";

describe("task columns", () => {
  it("shows every column when nothing is saved or the save is broken", () => {
    expect(parseColumns(null)).toEqual(ALL_COLUMNS);
    expect(parseColumns("{oops")).toEqual(ALL_COLUMNS);
    expect(parseColumns('{"a":1}')).toEqual(ALL_COLUMNS);
  });

  it("reads a saved list in the fixed order and drops unknown names", () => {
    expect(parseColumns('["due","status","nope"]')).toEqual(["status", "due"]);
  });

  it("hides and shows a column without changing the order", () => {
    const hidden = toggleColumn(ALL_COLUMNS, "project", false);
    expect(hidden).not.toContain("project");
    expect(toggleColumn(hidden, "project", true)).toEqual(ALL_COLUMNS);
  });

  it("builds one track per visible column plus the checkbox, the title and the row menu", () => {
    expect(gridTemplate(ALL_COLUMNS).split(" ")).toHaveLength(ALL_COLUMNS.length + 3);
    expect(gridTemplate([])).toBe("2.5rem minmax(0,1fr) 2.5rem");
  });
});

describe("rowLayoutFor", () => {
  it("uses cards on a phone, two-line rows on a tablet and aligned columns beyond", () => {
    expect(rowLayoutFor(390)).toBe("card");
    expect(rowLayoutFor(499)).toBe("card");
    // A 728 px window leaves about 528 px beside the app rail: still two-line rows, not cards.
    expect(rowLayoutFor(500)).toBe("stacked");
    expect(rowLayoutFor(528)).toBe("stacked");
    expect(rowLayoutFor(679)).toBe("stacked");
    expect(rowLayoutFor(680)).toBe("grid");
    expect(rowLayoutFor(1376)).toBe("grid");
  });

  it("shows aligned columns before the first measure, so a wide screen never flashes cards", () => {
    expect(rowLayoutFor(0)).toBe("grid");
  });
});

describe("fitColumns", () => {
  it("keeps every column when the table is wide or not measured", () => {
    expect(fitColumns(1376, ALL_COLUMNS)).toEqual({ shown: ALL_COLUMNS, hidden: 0 });
    expect(fitColumns(0, ALL_COLUMNS)).toEqual({ shown: ALL_COLUMNS, hidden: 0 });
  });

  it("hides owner first, then gates, then project, and counts them", () => {
    expect(fitColumns(920, ALL_COLUMNS).shown).not.toContain("owner");
    expect(fitColumns(920, ALL_COLUMNS).hidden).toBe(1);
    const narrow = fitColumns(680, ALL_COLUMNS);
    expect(narrow.shown).toEqual(["status", "priority", "due"]);
    expect(narrow.hidden).toBe(3);
  });
});

describe("column layout", () => {
  it("keeps a width inside the limits", () => {
    expect(resizeColumn(DEFAULT_LAYOUT, "status", 10).widths.status).toBe(COLUMN_MIN);
    expect(resizeColumn(DEFAULT_LAYOUT, "status", 9999).widths.status).toBe(COLUMN_MAX);
    expect(gridTemplate(["status"], resizeColumn(DEFAULT_LAYOUT, "status", 200))).toContain(
      "200px",
    );
  });

  it("keeps the icon and 3 characters visible at the minimum width", () => {
    const statusChromePx = 50; // measured live: trigger and chip padding, icon, gaps, chevron
    const charPx = 7; // text-xs
    expect(COLUMN_MIN - statusChromePx).toBeGreaterThanOrEqual(3 * charPx);
  });

  it("stops a column before the title loses its room", () => {
    expect(maxWidthFor(900, ["status", "owner"], DEFAULT_LAYOUT, "status")).toBeLessThan(
      COLUMN_MAX,
    );
    expect(maxWidthFor(300, ["status"], DEFAULT_LAYOUT, "status")).toBe(COLUMN_MIN);
  });

  it("moves a column to another slot and shows shown columns in that order", () => {
    const moved = moveColumn(DEFAULT_LAYOUT, "gates", "status");
    expect(moved.order[0]).toBe("gates");
    expect(orderColumns(["status", "gates"], moved)).toEqual(["gates", "status"]);
    expect(moveColumn(DEFAULT_LAYOUT, "gates", "gates")).toBe(DEFAULT_LAYOUT);
  });

  it("finds the shown neighbor for Move left and Move right", () => {
    expect(neighbor(["status", "due"], "status", -1)).toBeNull();
    expect(neighbor(["status", "due"], "status", 1)).toBe("due");
  });

  it("reads saved layouts per view and repairs bad values", () => {
    const saved = JSON.stringify({
      table: { order: ["gates", "nope", "gates", "due"], widths: { status: 5000, due: "x" } },
    });
    const table = parseLayouts(saved).table!;
    expect(table.order.slice(0, 2)).toEqual(["gates", "due"]);
    expect(table.order).toHaveLength(ALL_COLUMNS.length);
    expect(table.widths).toEqual({ status: COLUMN_MAX });
    expect(parseLayouts("{oops")).toEqual({});
    expect(parseLayouts(null)).toEqual({});
  });
});

describe("custom columns", () => {
  it("go last, keep a saved place and width, and give way after the built-in columns", () => {
    const shown = [...ALL_COLUMNS, "x_a", "x_b"] as const;
    const layout = withColumns(DEFAULT_LAYOUT, shown);
    expect(layout.order).toEqual(shown);
    const moved = resizeColumn(moveColumn(layout, "x_b", "status"), "x_b", 200);
    const read = parseLayouts(JSON.stringify({ table: moved })).table!;
    expect(read.order[0]).toBe("x_b");
    expect(widthOf(read, "x_b")).toBe(200);
    expect(fitColumns(900, shown, layout).shown).toEqual(["status", "priority", "due", "x_a"]);
  });
});
