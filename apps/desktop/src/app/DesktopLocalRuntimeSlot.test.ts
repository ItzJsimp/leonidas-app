import { describe, expect, it } from "@effect/vitest";

import { resolveLocalRuntimeSlotSha } from "./DesktopLocalRuntimeSlot.ts";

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
