import { describe, expect, it } from "vite-plus/test";

import { keepWarmRemainingLabel, keepWarmVisible } from "./KeepWarmControl";

const MINUTE = 60_000;

describe("keepWarmVisible", () => {
  it("shows for a 1 hour cache and hides for a 5 minute or unknown one", () => {
    expect(keepWarmVisible(null, 0, 60 * MINUTE)).toBe(true);
    expect(keepWarmVisible(null, 0, 5 * MINUTE)).toBe(false);
    expect(keepWarmVisible(null, 0, undefined)).toBe(false);
  });

  it("stays visible while keep-warm is on, even if the cache length is unknown", () => {
    expect(keepWarmVisible(10 * MINUTE, 0, undefined)).toBe(true);
    expect(keepWarmVisible(-MINUTE, 0, undefined)).toBe(false);
  });
});

describe("keepWarmRemainingLabel", () => {
  it("writes minutes under an hour and hours with minutes above", () => {
    expect(keepWarmRemainingLabel(45 * MINUTE, 0)).toBe("45m");
    expect(keepWarmRemainingLabel(135 * MINUTE, 0)).toBe("2h 15m");
    expect(keepWarmRemainingLabel(1000, 0)).toBe("1m");
  });
});
