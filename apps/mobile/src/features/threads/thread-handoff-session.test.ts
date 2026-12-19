import { describe, expect, it } from "vite-plus/test";
import { formatHandoffTokens, resolveHandoffSessionPosition } from "./thread-handoff-session";

const brief = (id: string) => ({ id, type: "handoff", strategy: "agent_brief" });

describe("resolveHandoffSessionPosition", () => {
  it("handles zero handoffs", () => {
    expect(resolveHandoffSessionPosition([{ id: "a", type: "message" }], "a")).toEqual({
      fromSession: 0,
      totalSessions: 1,
    });
  });
  it("handles one handoff", () => {
    expect(resolveHandoffSessionPosition([brief("h1")], "h1")).toEqual({
      fromSession: 1,
      totalSessions: 2,
    });
  });
  it("numbers two handoffs and ignores other strategies", () => {
    const items = [
      brief("h1"),
      { id: "x", type: "handoff", strategy: "manual_context" },
      brief("h2"),
    ];
    expect(resolveHandoffSessionPosition(items, "h1")).toEqual({
      fromSession: 1,
      totalSessions: 3,
    });
    expect(resolveHandoffSessionPosition(items, "h2")).toEqual({
      fromSession: 2,
      totalSessions: 3,
    });
  });
});

describe("formatHandoffTokens", () => {
  it("formats token counts", () => {
    expect(formatHandoffTokens(999)).toBe("999");
    expect(formatHandoffTokens(9_400)).toBe("9.4k");
    expect(formatHandoffTokens(312_000)).toBe("312k");
    expect(formatHandoffTokens(1_200_000)).toBe("1.2M");
  });
});
