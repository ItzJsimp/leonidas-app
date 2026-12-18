import { describe, expect, it } from "@effect/vitest";

import {
  resolveLocalRuntimeSlotSha,
  resolveLocalRuntimeUpdate,
  shouldRelaunchAfterRollback,
} from "./DesktopLocalRuntimeSlot.ts";

const base = {
  isPackaged: true,
  platform: "win32" as const,
  appVersion: "1.2.3",
  enabled: true,
  slotJson: JSON.stringify({ sha: "abc", builtAt: "x", appVersion: "1.2.3", healthy: true }),
};

describe("resolveLocalRuntimeSlotSha", () => {
  it("uses a valid slot", () => expect(resolveLocalRuntimeSlotSha(base)).toBe("abc"));
  it("is off without the enabled marker", () =>
    expect(resolveLocalRuntimeSlotSha({ ...base, enabled: false })).toBeNull());
  it("ignores a slot built for another app version", () =>
    expect(
      resolveLocalRuntimeSlotSha({
        ...base,
        slotJson: JSON.stringify({ sha: "abc", appVersion: "9.9.9" }),
      }),
    ).toBeNull());
  it("ignores an unhealthy slot", () =>
    expect(
      resolveLocalRuntimeSlotSha({
        ...base,
        slotJson: JSON.stringify({ sha: "abc", appVersion: "1.2.3", healthy: false }),
      }),
    ).toBeNull());
  it("ignores missing or bad slot.json, dev builds and other platforms", () => {
    expect(resolveLocalRuntimeSlotSha({ ...base, slotJson: null })).toBeNull();
    expect(resolveLocalRuntimeSlotSha({ ...base, slotJson: "{" })).toBeNull();
    expect(resolveLocalRuntimeSlotSha({ ...base, isPackaged: false })).toBeNull();
    expect(resolveLocalRuntimeSlotSha({ ...base, platform: "linux" })).toBeNull();
  });
});

describe("resolveLocalRuntimeUpdate", () => {
  const slot = (o: object = {}) =>
    JSON.stringify({ sha: "new1", appVersion: "1.0.0", healthy: true, ...o });
  const ready = JSON.stringify({ sha: "new1", at: "now" });
  const base = { runningSha: "old0", appVersion: "1.0.0", readyJson: ready, slotJson: slot() };

  it("offers a new healthy sha", () => {
    expect(resolveLocalRuntimeUpdate(base)).toBe("new1");
    expect(resolveLocalRuntimeUpdate({ ...base, runningSha: null })).toBe("new1");
  });
  it("offers nothing without a marker, for the running sha, or a bad slot", () => {
    expect(resolveLocalRuntimeUpdate({ ...base, readyJson: null })).toBeNull();
    expect(resolveLocalRuntimeUpdate({ ...base, runningSha: "new1" })).toBeNull();
    expect(resolveLocalRuntimeUpdate({ ...base, slotJson: slot({ healthy: false }) })).toBeNull();
    expect(
      resolveLocalRuntimeUpdate({ ...base, slotJson: slot({ appVersion: "0.9" }) }),
    ).toBeNull();
    expect(resolveLocalRuntimeUpdate({ ...base, slotJson: slot({ sha: "other" }) })).toBeNull();
  });
});

describe("shouldRelaunchAfterRollback", () => {
  it("relaunches only when the running slot was marked unhealthy", () => {
    expect(shouldRelaunchAfterRollback("abc", JSON.stringify({ healthy: false }))).toBe(true);
    expect(shouldRelaunchAfterRollback("abc", JSON.stringify({ healthy: true }))).toBe(false);
    expect(shouldRelaunchAfterRollback(null, JSON.stringify({ healthy: false }))).toBe(false);
  });
});
