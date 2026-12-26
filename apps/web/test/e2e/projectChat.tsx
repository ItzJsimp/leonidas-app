import { createMemoryHistory } from "@tanstack/react-router";
import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "../../src/AppRoot";
import { useUsageAnalyticsStore } from "../../src/lib/usageAnalytics/usageAnalyticsStore";
import { getRouter } from "../../src/router";
import { useTourStore } from "../../src/teach/tourStore";
import { render } from "../render";
import { E2E_AUTH_TOKEN } from "./config";

/** Pairs with the test server and opens the app on its Projects page. */
export async function openProjects() {
  const pairing = await fetch("/api/auth/browser-session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ credential: E2E_AUTH_TOKEN }),
  });
  expect(pairing.ok).toBe(true);
  localStorage.setItem(
    "t3code:client-settings:v1",
    JSON.stringify({ onboardingCompletedAt: "2026-01-01T00:00:00.000Z" }),
  );
  useTourStore.setState({ status: "done" });
  // The first run questions would cover the chat.
  useUsageAnalyticsStore.setState({ consent: "declined", performanceConsent: "declined" });
  const router = getRouter(createMemoryHistory({ initialEntries: ["/projects"] }));
  const screen = await render(<AppRoot router={router} />, { router: false });
  return { router, [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}

/** Opens the app and sends the first message of a new Project chat. */
export async function startProjectChat(message: string, wait: { readonly timeout: number }) {
  const app = await openProjects();
  const start = page
    .getByRole("region", { name: "Projects", exact: true })
    .getByRole("button", { name: /^workspace/ })
    // The left column lists the same project first.
    .last();
  await expect.element(start, wait).toBeVisible();
  // Not a mouse click: an update notice can lie over the button.
  (start.element() as HTMLElement).click();
  const composer = page.getByRole("textbox").first();
  await expect.element(composer, wait).toBeVisible();
  await userEvent.type(composer, message);
  await userEvent.keyboard("{Enter}");
  return app;
}
