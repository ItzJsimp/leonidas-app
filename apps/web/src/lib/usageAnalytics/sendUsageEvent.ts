import { APP_VERSION } from "../../branding";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";
import {
  buildPostHogPayload,
  isCompleteUsageEvent,
  osFromUserAgent,
  sanitizeUsageProperties,
  type UsageEventName,
} from "./usageEvents";
import { environmentBuckets, readHardware } from "./performanceMetrics";
import { useSentEventLog } from "./sentEventLog";
import { tierOf, withinDailyCap } from "./usageTiers";

const CAPTURE_URL = "https://eu.i.posthog.com/capture/";

/** Set at build time with VITE_POSTHOG_KEY. Without it, nothing is sent. */
function readApiKey(): string {
  return (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim() ?? "";
}

/**
 * Send one usage event. Does nothing unless the user said Yes and a key exists.
 * Failures are ignored on purpose: analytics must never affect the app.
 */
export function sendUsageEvent(name: UsageEventName, properties?: Record<string, unknown>): void {
  const state = useUsageAnalyticsStore.getState();
  if (state.internal) return;
  const apiKey = readApiKey();
  const consent = tierOf(name) === "performance" ? state.performanceConsent : state.consent;
  if (consent !== "granted" || apiKey.length === 0) return;
  const clean = sanitizeUsageProperties(name, properties);
  if (!isCompleteUsageEvent(name, clean)) return;
  // Every Performance event carries coarse hardware and display groups (ADR-0108).
  const payload =
    tierOf(name) === "performance" ? { ...clean, ...environmentBuckets(readHardware()) } : clean;
  const day = new Date().toISOString().slice(0, 10);
  const sentToday = state.dailyEvents.day === day ? state.dailyEvents.count : 0;
  if (!withinDailyCap(sentToday, name, payload)) return;
  state.setDailyEvents({ day, count: sentToday + 1 });
  const body = buildPostHogPayload({
    apiKey,
    installId: state.installId,
    friendLabel: state.friendLabel,
    event: name,
    properties: payload,
    appVersion: APP_VERSION,
    os: osFromUserAgent(globalThis.navigator?.userAgent ?? ""),
    timestamp: new Date(),
  });
  useSentEventLog.getState().record(name, body.properties);
  try {
    void fetch(CAPTURE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "omit",
    }).catch(() => undefined);
  } catch {
    // Ignore: see above.
  }
}
