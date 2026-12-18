import { describe, expect, it } from "vite-plus/test";

import { shouldAskUsageConsent } from "./usageConsentGate";

const base = {
  consent: "unknown" as const,
  hydrated: true,
  onboardingCompletedAt: "2026-10-24T09:00:00Z",
  tourEnded: true,
  teachingOpen: false,
};

describe("shouldAskUsageConsent", () => {
  it("waits until setup is finished, so it is never the first screen", () => {
    expect(shouldAskUsageConsent({ ...base, onboardingCompletedAt: null })).toBe(false);
    expect(shouldAskUsageConsent({ ...base, hydrated: false })).toBe(false);
  });

  it("waits for the tour, for a new profile and for one that had Leonidas before", () => {
    expect(shouldAskUsageConsent({ ...base, tourEnded: false })).toBe(false);
    expect(shouldAskUsageConsent(base)).toBe(true);
  });

  it("does not stack with an open tour card or spotlight", () => {
    expect(shouldAskUsageConsent({ ...base, teachingOpen: true })).toBe(false);
  });

  it("never asks twice", () => {
    expect(shouldAskUsageConsent({ ...base, consent: "granted" })).toBe(false);
    expect(shouldAskUsageConsent({ ...base, consent: "declined" })).toBe(false);
  });
});
