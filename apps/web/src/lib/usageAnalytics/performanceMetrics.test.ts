import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ENVIRONMENT_BUCKET_KEYS,
  environmentBuckets,
  resourceSample,
  smoothnessSummary,
  startupTimings,
} from "./performanceMetrics";
import { sendUsageEvent } from "./sendUsageEvent";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";
import { sanitizeUsageProperties } from "./usageEvents";

describe("environment buckets", () => {
  it("groups hardware and display so no exact value leaves", () => {
    expect(
      environmentBuckets({ cores: 14, memoryGb: 8, screenWidth: 2560, pixelRatio: 1.25 }),
    ).toEqual({
      cores_bucket: "16_plus",
      memory_bucket: "8_plus",
      screen_bucket: "2560_plus",
      dpr_bucket: "1_5",
    });
    expect(Object.keys(environmentBuckets({}))).toEqual([...ENVIRONMENT_BUCKET_KEYS]);
    expect(environmentBuckets({}).cores_bucket).toBe("unknown");
  });
});

describe("metric helpers", () => {
  it("reads start-up from load, or from dom ready when load is missing", () => {
    expect(
      startupTimings({
        domContentLoadedEventEnd: 400,
        loadEventEnd: 900,
        firstContentfulPaint: 300,
      }),
    ).toEqual({ ms: 900, ms_dom_ready: 400, ms_first_paint: 300 });
    expect(startupTimings({ domContentLoadedEventEnd: 400 })).toEqual({
      ms: 400,
      ms_dom_ready: 400,
    });
    expect(startupTimings({})).toBeNull();
  });

  it("summarises long tasks and ranks the longest", () => {
    expect(smoothnessSummary([60, 300, 80], 42)).toEqual({
      seconds: 42,
      long_tasks: 3,
      ms: 300,
      longest_task_ms: 300,
    });
    expect(smoothnessSummary([], 5).long_tasks).toBe(0);
  });

  it("rounds memory to 50 MB and nodes to 500", () => {
    expect(resourceSample(137 * 1_048_576, 1730)).toEqual({ heap_mb: 150, dom_nodes: 1500 });
    expect(resourceSample(undefined, 100)).toBeNull();
  });
});

describe("hostile strings never reach a Performance payload", () => {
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

  it("drops strings in every field of the new events", () => {
    for (const name of ["app_startup", "ui_smoothness", "resource_sample"] as const) {
      const fields = Object.fromEntries(
        ["ms", "seconds", "heap_mb", "long_tasks", "path", "prompt", "key"].map((key, i) => [
          key,
          hostile[i % hostile.length],
        ]),
      );
      expect(sanitizeUsageProperties(name, fields)).toEqual({});
      sendUsageEvent(name, { ...fields, ms: 10, seconds: 5, heap_mb: 50 });
    }
    const bodies = fetchMock.mock.calls.map((call) => String(call[1]?.body));
    expect(bodies).toHaveLength(3);
    for (const body of bodies) for (const text of hostile) expect(body).not.toContain(text);
  });

  it("adds the hardware groups to Performance events and not to Usage events", () => {
    sendUsageEvent("app_startup", { ms: 800 });
    sendUsageEvent("app_opened", { days_since_install: 1, launch_count: 1 });
    const [performance, usage] = fetchMock.mock.calls.map((call) => String(call[1]?.body));
    expect(performance).toContain("cores_bucket");
    expect(usage).not.toContain("cores_bucket");
  });
});
