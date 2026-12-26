import { describe, expect, it } from "vite-plus/test";

import { dropIndex, moveRank, rerank } from "./taskRank.logic";

describe("rerank", () => {
  it("ranks the group in order and keeps other ranks", () => {
    expect(rerank({ other: 7, b: 9 }, ["b", "a"])).toEqual({ other: 7, b: 1, a: 2 });
  });
});

describe("moveRank", () => {
  const ids = ["a", "b", "c", "d"];
  const ordered = (ranks: Record<string, number>) =>
    Object.keys(ranks).toSorted((x, y) => ranks[x]! - ranks[y]!);

  it("moves a row to the top and leaves unranked rows below alone", () => {
    expect(moveRank({}, ids, "d", 0)).toEqual({ d: 1 });
  });
  it("moves a row to the bottom", () => {
    expect(ordered(moveRank({}, ids, "a", 99))).toEqual(["b", "c", "d", "a"]);
  });
  it("moves a row inside a group and re-ranks the ranked rows below", () => {
    const ranks = moveRank({ d: 1, a: 2, other: 5 }, ["d", "a", "b", "c"], "b", 1);
    expect(ranks).toEqual({ d: 1, b: 2, a: 3, other: 5 });
  });
  it("gives an unranked row a rank below the rows above it", () => {
    expect(moveRank({ a: 1 }, ids, "d", 2)).toEqual({ a: 1, b: 2, d: 3 });
  });
});

describe("dropIndex", () => {
  const ids = ["a", "b", "c"];
  it("reads the half of the row under the pointer", () => {
    expect(dropIndex(ids, "c", "a", "before")).toBe(0);
    expect(dropIndex(ids, "a", "c", "after")).toBe(2);
  });
  it("ignores a drop that moves nothing or leaves the group", () => {
    expect(dropIndex(ids, "a", "b", "before")).toBeNull();
    expect(dropIndex(ids, "a", "a", "after")).toBeNull();
    expect(dropIndex(ids, "a", "elsewhere", "after")).toBeNull();
  });
});
