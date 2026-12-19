import { describe, expect, it } from "@effect/vitest";

import { stoppingPointFromReply, stoppingPointSetSince } from "./stoppingPointFill.ts";

// A whole minute, so the run start can be placed inside it.
const at = (minute: number) => 29_950_000 * 60_000 + minute * 60_000;
const entry = (timestamp: number, note: string) => ({ timestamp, note }) as never;

describe("stoppingPointSetSince", () => {
  it("counts a write in the run's start minute and later", () => {
    const startedAt = at(5) + 40_000;
    expect(stoppingPointSetSince({ history: [entry(at(5), "stopping point")] }, startedAt)).toBe(
      true,
    );
    expect(stoppingPointSetSince({ history: [entry(at(4), "stopping point")] }, startedAt)).toBe(
      false,
    );
    expect(stoppingPointSetSince({ history: [entry(at(9), "status → review")] }, startedAt)).toBe(
      false,
    );
  });
});

describe("stoppingPointFromReply", () => {
  it("returns null with no text", () => {
    expect(stoppingPointFromReply("  ", "completed")).toBeNull();
    expect(stoppingPointFromReply(null, "completed")).toBeNull();
  });
  it("strips markup and keeps a short reply whole", () => {
    expect(stoppingPointFromReply("### Done\n\n- **Fixed** `a.ts`", "completed")).toBe(
      "Done Fixed a.ts",
    );
  });
  it("keeps the tail of a long reply within the limit, from a sentence start", () => {
    const long = `${"Old words here. ".repeat(80)}Next: wire the button. Then run the tests.`;
    const out = stoppingPointFromReply(long, "completed")!;
    expect(out.length).toBeLessThanOrEqual(600);
    expect(out.endsWith("Then run the tests.")).toBe(true);
    expect(out.startsWith("Old") || out.startsWith("Next")).toBe(true);
  });
  it("says so when the run did not complete", () => {
    expect(stoppingPointFromReply("Halfway.", "failed")).toBe("Run failed. Halfway.");
  });
});
