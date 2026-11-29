import { describe, expect, it } from "vite-plus/test";

import { releaseVelocity, sheetOffset, shouldDismissSheet } from "./sheetDrag";

describe("sheetOffset", () => {
  it("follows the finger down 1:1", () => {
    expect(sheetOffset(120, 600)).toBe(120);
  });
  it("resists upward and never reaches the full drag", () => {
    const offset = sheetOffset(-100, 600);
    expect(offset).toBeLessThan(0);
    expect(offset).toBeGreaterThan(-100);
  });
});

describe("shouldDismissSheet", () => {
  it("keeps a sheet that was dragged a little and let go slowly", () => {
    expect(shouldDismissSheet(80, 0, 600)).toBe(false);
  });
  it("closes a sheet dragged past 40% of its height", () => {
    expect(shouldDismissSheet(320, 0, 600)).toBe(true);
  });
  it("closes a sheet that was flicked down fast", () => {
    expect(shouldDismissSheet(60, 2000, 600)).toBe(true);
  });
  it("keeps a sheet that was flicked back up", () => {
    expect(shouldDismissSheet(200, -1500, 600)).toBe(false);
  });
});

describe("releaseVelocity", () => {
  it("reads px per second from the newest samples", () => {
    expect(
      releaseVelocity([
        { y: 0, t: 0 },
        { y: 10, t: 50 },
        { y: 30, t: 100 },
      ]),
    ).toBeCloseTo(300);
  });
  it("is zero with no movement history", () => {
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ y: 5, t: 10 }])).toBe(0);
  });
});
