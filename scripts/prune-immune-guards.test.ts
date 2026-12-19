import { describe, expect, it } from "vite-plus/test";
import { pruneGuards } from "./prune-immune-guards.mjs";

const now = Date.parse("2026-12-18T00:00:00Z");
describe("pruneGuards", () => {
  it("drops a guard unused for 60 days and keeps a recent or triggered one", () => {
    const guards = [
      { id: "old", created_at: "2026-09-01T00:00:00Z", last_triggered: null },
      { id: "new", created_at: "2026-12-01T00:00:00Z", last_triggered: null },
      { id: "used", created_at: "2026-09-01T00:00:00Z", last_triggered: "2026-12-10T00:00:00Z" },
    ];
    expect(pruneGuards(guards, now).map((g: { id: string }) => g.id)).toEqual(["new", "used"]);
  });
});
