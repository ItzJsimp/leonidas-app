import { describe, expect, it } from "vite-plus/test";

import {
  ALL_COLUMNS,
  fitColumns,
  gridTemplate,
  parseColumns,
  rowLayoutFor,
  toggleColumn,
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
