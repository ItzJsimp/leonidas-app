import { describe, expect, it } from "vite-plus/test";

import { PEEK_WIDTH_PX, adjacentTaskId, peekModeFor } from "./taskPeek.logic";

describe("peekModeFor", () => {
  it("opens a sheet on a phone, floats over a tablet and sits beside the table on a desktop", () => {
    expect(peekModeFor(390)).toBe("sheet");
    expect(peekModeFor(499)).toBe("sheet");
    expect(peekModeFor(528)).toBe("overlay");
    expect(peekModeFor(728)).toBe("overlay");
    expect(peekModeFor(1023)).toBe("overlay");
    expect(peekModeFor(1024)).toBe("inline");
    expect(peekModeFor(1376)).toBe("inline");
  });

  it("shows the wide mode before the first measure", () => {
    expect(peekModeFor(0)).toBe("inline");
  });

  it("is 468 px wide", () => {
    expect(PEEK_WIDTH_PX).toBe(468);
  });
});

describe("adjacentTaskId", () => {
  const ids = ["a", "b", "c"];
  it("steps to the previous and next task and stops at the ends", () => {
    expect(adjacentTaskId(ids, "b", 1)).toBe("c");
    expect(adjacentTaskId(ids, "b", -1)).toBe("a");
    expect(adjacentTaskId(ids, "a", -1)).toBeNull();
    expect(adjacentTaskId(ids, "c", 1)).toBeNull();
  });
  it("gives null for a task that is not in the list", () => {
    expect(adjacentTaskId(ids, "x", 1)).toBeNull();
  });
});
