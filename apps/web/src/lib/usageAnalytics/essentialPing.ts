import { APP_VERSION } from "../../branding";
import { useSentEventLog } from "./sentEventLog";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";
import { osFromUserAgent } from "./usageEvents";

const CAPTURE_URL = "https://eu.i.posthog.com/capture/";
/** One shared id for every install, so the ping cannot tie two launches to one machine. */
const PING_DISTINCT_ID = "essential-ping";

let sent = false;

export function archFromUserAgent(userAgent: string): "x64" | "arm64" | "other" {
  if (/arm64|aarch64|ARM64/i.test(userAgent)) return "arm64";
  if (/x86_64|x64|Win64|WOW64|amd64/i.test(userAgent)) return "x64";
  return "other";
}

/**
 * ADR-0108 Essential ping: one count-only message per launch with the app version, the OS, the
 * architecture and whether the last session crashed. No install id, no consent needed. It stays
 * off until counsel confirms it: a build sends it only with VITE_ESSENTIAL_PING=on.
 * shortcut: the server must also discard client IPs (a PostHog project setting), upgrade if it cannot.
 */
export function sendEssentialPing(crashed: boolean): void {
  if (sent || import.meta.env.VITE_ESSENTIAL_PING !== "on") return;
  const apiKey = (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim() ?? "";
  if (apiKey.length === 0 || useUsageAnalyticsStore.getState().internal) return;
  sent = true;
  const userAgent = globalThis.navigator?.userAgent ?? "";
  const properties = {
    app_version: APP_VERSION,
    os: osFromUserAgent(userAgent),
    arch: archFromUserAgent(userAgent),
    crashed: crashed ? 1 : 0,
    $geoip_disable: true,
    $process_person_profile: false,
  };
  useSentEventLog.getState().record("essential_ping", properties);
  try {
    void fetch(CAPTURE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        event: "essential_ping",
        distinct_id: PING_DISTINCT_ID,
        timestamp: new Date().toISOString(),
        properties,
      }),
      keepalive: true,
      credentials: "omit",
    }).catch(() => undefined);
  } catch {
    // Analytics must never affect the app.
  }
}
