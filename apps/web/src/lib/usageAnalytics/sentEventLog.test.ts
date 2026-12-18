import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { SENT_EVENT_LOG_LIMIT, useSentEventLog } from "./sentEventLog";
import { sendUsageEvent } from "./sendUsageEvent";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";

const initial = useUsageAnalyticsStore.getState();

beforeEach(() => {
  useUsageAnalyticsStore.setState(initial, true);
  useSentEventLog.getState().clear();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
  vi.stubEnv("VITE_POSTHOG_KEY", "phc_test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("sent event log", () => {
  it("lists each event that left, with the properties that left", () => {
    useUsageAnalyticsStore.setState({ consent: "granted" });
    sendUsageEvent("feature_used", { feature: "tasks", path: "C:/Users/x" });
    const [entry] = useSentEventLog.getState().entries;
    expect(entry?.name).toBe("feature_used");
    expect(entry?.properties).toMatchObject({ feature: "tasks" });
    expect(JSON.stringify(entry)).not.toContain("C:/Users/x");
  });

  it("lists nothing for an event that was not sent", () => {
    sendUsageEvent("feature_used", { feature: "tasks" });
    expect(useSentEventLog.getState().entries).toHaveLength(0);
  });

  it("keeps only the newest events", () => {
    for (let i = 0; i < SENT_EVENT_LOG_LIMIT + 5; i += 1) {
      useSentEventLog.getState().record("crash", { n: i });
    }
    const { entries } = useSentEventLog.getState();
    expect(entries).toHaveLength(SENT_EVENT_LOG_LIMIT);
    expect(entries.at(-1)?.properties.n).toBe(SENT_EVENT_LOG_LIMIT + 4);
  });
});

describe("deleteMyData", () => {
  it("gives a new install id, clears history and keeps the answers", () => {
    useUsageAnalyticsStore.setState({
      consent: "granted",
      performanceConsent: "declined",
      friendLabel: "Tester",
      featuresSeen: ["chat"],
      cohortsSent: [1],
      firstRunSent: true,
      launchCount: 9,
    });
    const before = useUsageAnalyticsStore.getState().installId;
    const old = useUsageAnalyticsStore.getState().deleteMyData();
    const after = useUsageAnalyticsStore.getState();
    expect(old).toBe(before);
    expect(after.installId).not.toBe(before);
    expect(after).toMatchObject({
      consent: "granted",
      performanceConsent: "declined",
      friendLabel: "",
      featuresSeen: [],
      cohortsSent: [],
      firstRunSent: false,
      launchCount: 0,
    });
  });
});
