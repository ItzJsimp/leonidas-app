// End to end: opening a file from a draft chat must render, not loop.
import { createMemoryHistory } from "@tanstack/react-router";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { E2E_AUTH_TOKEN } from "../../test/e2e/config";
import { render } from "../../test/render";
import { AppRoot } from "../AppRoot";
import { useUsageAnalyticsStore } from "../lib/usageAnalytics/usageAnalyticsStore";
import { getRouter } from "../router";
import { useTourStore } from "../teach/tourStore";
import "../index.css";

const E2E_TIMEOUT_MS = 90_000;
const wait = { timeout: E2E_TIMEOUT_MS };

async function waitForElement(selector: string): Promise<HTMLElement> {
  const deadline = Date.now() + E2E_TIMEOUT_MS;
  for (;;) {
    const element = document.querySelector<HTMLElement>(selector);
    if (element) return element;
    if (Date.now() > deadline) throw new Error(`No element matches ${selector}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

describe("ChatView draft file (e2e)", () => {
  it(
    "opens a file from a draft chat without a render loop",
    async () => {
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
      await page.viewport(1280, 800);
      const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
      await using _screen = await render(<AppRoot router={router} />, { router: false });
      await waitForElement('[contenteditable="true"]');

      await userEvent.keyboard("{Control>}p{/Control}");
      const picker = await waitForElement('[data-testid="project-file-picker"]');
      expect(picker).toBeTruthy();
      await userEvent.keyboard("README");
      await page.getByRole("option", { name: /README\.md/ }).click();

      await expect
        .element(page.getByRole("button", { name: "Close README.md" }), wait)
        .toBeVisible();
      expect(document.body.textContent).not.toContain("Too many re-renders");
    },
    E2E_TIMEOUT_MS * 2,
  );
});
