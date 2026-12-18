import { describe, expect, it } from "vite-plus/test";

import { mergeTeachStatus, parseTeachStatus } from "./teachStatus.ts";

const item = (state: "later" | "tried" | "done", at: string) => ({ state, at });

describe("teach status", () => {
  it("keeps the later time per item and never goes back from a final state", () => {
    const merged = mergeTeachStatus(
      {
        version: 1,
        items: {
          a: item("done", "2026-01-01T00:00:00Z"),
          b: item("later", "2026-01-01T00:00:00Z"),
        },
      },
      {
        version: 1,
        items: {
          a: item("later", "2026-02-01T00:00:00Z"),
          b: item("tried", "2025-01-01T00:00:00Z"),
        },
      },
    );
    expect(merged.items.a?.state).toBe("done");
    expect(merged.items.b?.state).toBe("tried");
  });

  it("reads a broken or old file as empty and drops bad items", () => {
    expect(parseTeachStatus("x").items).toEqual({});
    expect(parseTeachStatus({ version: 2, items: {} }).items).toEqual({});
    const parsed = parseTeachStatus({
      version: 1,
      items: { ok: item("done", "2026-01-01T00:00:00Z"), bad: { state: "x", at: "y" } },
    });
    expect(Object.keys(parsed.items)).toEqual(["ok"]);
  });
});
