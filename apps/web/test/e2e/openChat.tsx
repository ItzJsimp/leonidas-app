import { createMemoryHistory } from "@tanstack/react-router";
import { expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { AppRoot } from "../../src/AppRoot";
import { useUsageAnalyticsStore } from "../../src/lib/usageAnalytics/usageAnalyticsStore";
import { getRouter } from "../../src/router";
import { useTourStore } from "../../src/teach/tourStore";
import { render } from "../render";
import { E2E_AUTH_TOKEN } from "./config";

export const E2E_TIMEOUT_MS = 90_000;

async function waitForElement<T extends Element>(
  selector: string,
  matches: (element: T) => boolean = () => true,
): Promise<T> {
  const deadline = Date.now() + E2E_TIMEOUT_MS;
  for (;;) {
    const element = [...document.querySelectorAll<T>(selector)].find(matches);
    if (element !== undefined) return element;
    if (Date.now() > deadline) throw new Error(`No element matches ${selector}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** Pairs with the test server and mounts the app, which starts on a new chat. Returns the composer. */
export async function openChat() {
  const pairing = await fetch("/api/auth/browser-session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ credential: E2E_AUTH_TOKEN }),
  });
  expect(pairing.ok).toBe(true);
  // A finished first run, so no setup dialog covers the chat.
  localStorage.setItem(
    "t3code:client-settings:v1",
    JSON.stringify({ onboardingCompletedAt: "2026-01-01T00:00:00.000Z" }),
  );
  useTourStore.setState({ status: "done" });
  // The first run questions would cover the chat.
  useUsageAnalyticsStore.setState({ consent: "declined", performanceConsent: "declined" });
  await page.viewport(1280, 800);
  const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
  const screen = await render(<AppRoot router={router} />, { router: false });
  const editor = await waitForElement<HTMLElement>('[contenteditable="true"]');
  return { screen, router, editor, composer: page.elementLocator(editor) };
}
