import { describe, expect, it } from "vite-plus/test";

import { PROVIDER_CHECK_MIN_GAP_MS, claimProviderCheck } from "./providerCheckThrottle";

describe("claimProviderCheck", () => {
  it("allows one check per provider per window", () => {
    expect(claimProviderCheck("env:codex", 1_000)).toBe(true);
    expect(claimProviderCheck("env:codex", 1_000 + PROVIDER_CHECK_MIN_GAP_MS - 1)).toBe(false);
    expect(claimProviderCheck("env:claudeAgent", 1_500)).toBe(true);
    expect(claimProviderCheck("env:codex", 1_000 + PROVIDER_CHECK_MIN_GAP_MS)).toBe(true);
  });
});
