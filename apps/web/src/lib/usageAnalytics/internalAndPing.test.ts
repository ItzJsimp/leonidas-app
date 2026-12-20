import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { sendUsageEvent } from "./sendUsageEvent";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";
import {
  USAGE_COST_BUCKETS,
  USAGE_TOKEN_BUCKETS,
  costBucket,
  isCompleteUsageEvent,
  sanitizeUsageProperties,
  tokenBucket,
} from "./usageEvents";
import { tierOf } from "./usageTiers";

const initial = useUsageAnalyticsStore.getState();
const fetchMock = vi.fn();

beforeEach(() => {
  useUsageAnalyticsStore.setState(initial, true);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("VITE_POSTHOG_KEY", "phc_test");
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("internal flag", () => {
  it("sends nothing from a flagged install, even with both consents", () => {
    useUsageAnalyticsStore.setState({ consent: "granted", performanceConsent: "granted" });
    sendUsageEvent("crash");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    useUsageAnalyticsStore.getState().setInternal(true);
    sendUsageEvent("crash");
    sendUsageEvent("app_opened", { days_since_install: 1, launch_count: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Essential ping", () => {
  async function load() {
    const store = (await import("./usageAnalyticsStore")).useUsageAnalyticsStore;
    return { ping: await import("./essentialPing"), store };
  }

  it("sends nothing unless the build flag is on", async () => {
    const { ping } = await load();
    ping.sendEssentialPing(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends one count-only message per launch, with no install id and no consent", async () => {
    vi.stubEnv("VITE_ESSENTIAL_PING", "on");
    const { ping, store } = await load();
    store.setState({ consent: "declined", performanceConsent: "declined" });
    ping.sendEssentialPing(true);
    ping.sendEssentialPing(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1].body));
    expect(body.event).toBe("essential_ping");
    expect(body.distinct_id).toBe("essential-ping");
    expect(body.distinct_id).not.toBe(store.getState().installId);
    expect(Object.keys(body.properties).toSorted()).toEqual(
      [
        "$geoip_disable",
        "$process_person_profile",
        "app_version",
        "arch",
        "crashed",
        "os",
      ].toSorted(),
    );
    expect(body.properties.crashed).toBe(1);
  });

  it("sends nothing from a flagged install", async () => {
    vi.stubEnv("VITE_ESSENTIAL_PING", "on");
    const { ping, store } = await load();
    store.getState().setInternal(true);
    ping.sendEssentialPing(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads the architecture from the user agent", async () => {
    const { ping } = await load();
    expect(ping.archFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("x64");
    expect(ping.archFromUserAgent("Mozilla/5.0 (Windows NT 10.0; ARM64)")).toBe("arm64");
    expect(ping.archFromUserAgent("my prompt")).toBe("other");
  });
});

describe("turn_tokens", () => {
  it("is a Usage event with a coarse bucket and a fixed provider", () => {
    expect(tierOf("turn_tokens")).toBe("usage");
    expect(tokenBucket(0)).toBeUndefined();
    expect(tokenBucket(999)).toBe("under_1k");
    expect(tokenBucket(5_000)).toBe("1k_10k");
    expect(tokenBucket(50_000)).toBe("10k_100k");
    expect(tokenBucket(500_000)).toBe("100k_1m");
    expect(tokenBucket(5_000_000)).toBe("over_1m");
    const clean = sanitizeUsageProperties("turn_tokens", {
      tokens_bucket: "1k_10k",
      provider: "my prompt",
      tokens: 1234,
    });
    expect(clean).toEqual({ tokens_bucket: "1k_10k" });
    expect(isCompleteUsageEvent("turn_tokens", clean)).toBe(true);
    expect(
      isCompleteUsageEvent(
        "turn_tokens",
        sanitizeUsageProperties("turn_tokens", { tokens_bucket: "sk-123" }),
      ),
    ).toBe(false);
    expect(USAGE_TOKEN_BUCKETS).toHaveLength(5);
  });

  it("buckets the cost in coarse steps and drops anything else", () => {
    expect(costBucket(undefined)).toBeUndefined();
    expect(costBucket(0)).toBeUndefined();
    expect(costBucket(Number.NaN)).toBeUndefined();
    expect(costBucket(0.004)).toBe("under_1c");
    expect(costBucket(0.05)).toBe("1c_10c");
    expect(costBucket(0.5)).toBe("10c_1usd");
    expect(costBucket(5)).toBe("1usd_10usd");
    expect(costBucket(50)).toBe("over_10usd");
    const clean = sanitizeUsageProperties("turn_tokens", {
      tokens_bucket: "1k_10k",
      cost_bucket: "10c_1usd",
      cost: 0.4321,
    });
    expect(clean).toEqual({ tokens_bucket: "1k_10k", cost_bucket: "10c_1usd" });
    expect(
      sanitizeUsageProperties("turn_tokens", { tokens_bucket: "1k_10k", cost_bucket: "sk-123" }),
    ).toEqual({ tokens_bucket: "1k_10k" });
    expect(USAGE_COST_BUCKETS).toHaveLength(5);
  });

  it("keeps Performance consent apart: declining Usage sends no token event", () => {
    useUsageAnalyticsStore.setState({ consent: "declined", performanceConsent: "granted" });
    sendUsageEvent("turn_tokens", { tokens_bucket: "1k_10k" });
    expect(fetchMock).not.toHaveBeenCalled();
    useUsageAnalyticsStore.setState({ consent: "granted", performanceConsent: "declined" });
    sendUsageEvent("turn_tokens", { tokens_bucket: "1k_10k" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
