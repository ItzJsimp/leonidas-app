import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { sendUsageEvent } from "./sendUsageEvent";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";
import { isCompleteUsageEvent, sanitizeUsageProperties } from "./usageEvents";
import { cohortDue, createRageDetector } from "./usageSignals";

describe("cohortDue", () => {
  it("counts a return inside the window once", () => {
    expect(cohortDue(0, [])).toBeNull();
    expect(cohortDue(1, [])).toBe(1);
    expect(cohortDue(1, [1])).toBeNull();
    expect(cohortDue(8, [1])).toBe(7);
    expect(cohortDue(33, [1, 7])).toBe(30);
  });

  it("counts nothing between windows or long after", () => {
    expect(cohortDue(4, [])).toBeNull();
    expect(cohortDue(20, [])).toBeNull();
    expect(cohortDue(120, [])).toBeNull();
  });
});

describe("createRageDetector", () => {
  it("fires on four fast clicks on one spot, then goes quiet", () => {
    const isRage = createRageDetector();
    expect([0, 200, 400].map((at) => isRage(at, 100, 100))).toEqual([false, false, false]);
    expect(isRage(600, 105, 98)).toBe(true);
    expect([800, 900, 1000, 1100].map((at) => isRage(at, 100, 100))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("ignores slow clicks and clicks in different places", () => {
    const isRage = createRageDetector();
    expect([0, 1000, 2000, 3000, 4000].map((at) => isRage(at, 10, 10))).not.toContain(true);
    const spread = createRageDetector();
    expect([0, 100, 200, 300].map((at, i) => spread(at, i * 200, 0))).not.toContain(true);
  });
});

describe("new Usage events", () => {
  const hostile = ["C:/Users/x", "my prompt", "sk-123"];
  const fetchMock = vi.fn();
  const initial = useUsageAnalyticsStore.getState();

  beforeEach(() => {
    useUsageAnalyticsStore.setState(initial, true);
    useUsageAnalyticsStore.setState({ consent: "granted", performanceConsent: "granted" });
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("VITE_POSTHOG_KEY", "phc_test");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps only a fixed feature id or a fixed cohort day", () => {
    expect(sanitizeUsageProperties("rage_click", { feature: "chat" })).toEqual({ feature: "chat" });
    expect(sanitizeUsageProperties("feature_first_use", { feature: "my prompt" })).toEqual({});
    expect(isCompleteUsageEvent("rage_click", {})).toBe(false);
    expect(isCompleteUsageEvent("cohort_return", { day: 7 })).toBe(true);
    expect(isCompleteUsageEvent("cohort_return", { day: 5 })).toBe(false);
  });

  it("never lets a hostile string into the payload", () => {
    for (const name of ["feature_first_use", "rage_click", "cohort_return"] as const) {
      const fields = Object.fromEntries(
        ["feature", "day", "path", "prompt", "key"].map((key, i) => [key, hostile[i % 3]]),
      );
      sendUsageEvent(name, fields);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    sendUsageEvent("rage_click", { feature: "chat", path: hostile[0], prompt: hostile[1] });
    sendUsageEvent("cohort_return", { day: 7, key: hostile[2] });
    const bodies = fetchMock.mock.calls.map((call) => String(call[1]?.body));
    expect(bodies).toHaveLength(2);
    for (const body of bodies) for (const text of hostile) expect(body).not.toContain(text);
  });

  it("marks a feature seen only the first time", () => {
    const { markFeatureSeen } = useUsageAnalyticsStore.getState();
    expect(markFeatureSeen("tasks")).toBe(true);
    expect(markFeatureSeen("tasks")).toBe(false);
  });
});
