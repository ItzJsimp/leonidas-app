import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { sendUsageEvent } from "./sendUsageEvent";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";
import { DAILY_EVENT_CAP, PRIORITY_RESERVE, tierOf, withinDailyCap } from "./usageTiers";

const initial = useUsageAnalyticsStore.getState();
const fetchMock = vi.fn();

beforeEach(() => {
  useUsageAnalyticsStore.setState(initial, true);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("VITE_POSTHOG_KEY", "phc_test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const sent = () => fetchMock.mock.calls.length;

describe("two separate switches", () => {
  it("puts crash and error events under Performance, everything else under Usage", () => {
    expect(tierOf("crash")).toBe("performance");
    expect(tierOf("error_shown")).toBe("performance");
    expect(tierOf("app_opened")).toBe("usage");
  });

  it("declining Usage still sends Performance events", () => {
    useUsageAnalyticsStore.setState({ consent: "declined", performanceConsent: "granted" });
    sendUsageEvent("app_opened", { days_since_install: 1, launch_count: 1 });
    expect(sent()).toBe(0);
    sendUsageEvent("crash");
    expect(sent()).toBe(1);
  });

  it("declining Performance still sends Usage events", () => {
    useUsageAnalyticsStore.setState({ consent: "granted", performanceConsent: "declined" });
    sendUsageEvent("crash");
    expect(sent()).toBe(0);
    sendUsageEvent("app_opened", { days_since_install: 1, launch_count: 1 });
    expect(sent()).toBe(1);
  });
});

describe("daily event cap", () => {
  it("stops sending at the cap", () => {
    expect(withinDailyCap(DAILY_EVENT_CAP - 1, "error_shown", { kind: "other" })).toBe(true);
    expect(withinDailyCap(DAILY_EVENT_CAP, "error_shown", { kind: "other" })).toBe(false);
  });

  it("keeps the last slots for errors and slow timings", () => {
    const start = DAILY_EVENT_CAP - PRIORITY_RESERVE;
    expect(withinDailyCap(start - 1, "feature_used", { feature: "chat" })).toBe(true);
    expect(withinDailyCap(start, "feature_used", { feature: "chat" })).toBe(false);
    expect(withinDailyCap(start, "crash", {})).toBe(true);
    expect(withinDailyCap(start, "session_duration", { ms: 5000 })).toBe(true);
    expect(withinDailyCap(start, "session_duration", { ms: 40 })).toBe(false);
  });

  it("counts sent events per day and resets on a new day", () => {
    useUsageAnalyticsStore.setState({ consent: "granted", performanceConsent: "granted" });
    sendUsageEvent("crash");
    sendUsageEvent("crash");
    expect(useUsageAnalyticsStore.getState().dailyEvents.count).toBe(2);
    useUsageAnalyticsStore.setState({ dailyEvents: { day: "2000-01-01", count: 999 } });
    sendUsageEvent("crash");
    expect(useUsageAnalyticsStore.getState().dailyEvents.count).toBe(1);
  });

  it("sends nothing once the day is full", () => {
    const day = new Date().toISOString().slice(0, 10);
    useUsageAnalyticsStore.setState({
      consent: "granted",
      performanceConsent: "granted",
      dailyEvents: { day, count: DAILY_EVENT_CAP },
    });
    sendUsageEvent("crash");
    expect(sent()).toBe(0);
  });
});
