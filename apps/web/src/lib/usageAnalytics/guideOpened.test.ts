import { afterEach, expect, it, vi } from "vite-plus/test";

import { sendUsageEvent } from "./sendUsageEvent";
import { useUsageAnalyticsStore } from "./usageAnalyticsStore";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  useUsageAnalyticsStore.getState().setConsent("unknown");
});

function send() {
  const fetchMock = vi.fn(() => Promise.resolve(new Response()));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("VITE_POSTHOG_KEY", "test-key");
  sendUsageEvent("guide_opened", { prompt: "secret text" });
  return fetchMock;
}

it("sends guide_opened only with the Usage switch on, and with no extra fields", () => {
  useUsageAnalyticsStore.getState().setConsent("unknown");
  expect(send()).not.toHaveBeenCalled();
  useUsageAnalyticsStore.getState().setConsent("granted");
  const fetchMock = send();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const body = String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body);
  expect(body).toContain("guide_opened");
  expect(body).not.toContain("secret text");
});
