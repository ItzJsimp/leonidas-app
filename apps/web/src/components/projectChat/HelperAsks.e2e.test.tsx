// End to end: the real app and the real server. Scripted `codex` processes start helpers through
// the app's own MCP tool, and each helper reports the answer that reached it. See test/e2e.
import { createMemoryHistory } from "@tanstack/react-router";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { E2E_AUTH_TOKEN } from "../../../test/e2e/config";
import { render } from "../../../test/render";
import { AppRoot } from "../../AppRoot";
import { getRouter } from "../../router";
import { useTourStore } from "../../teach/tourStore";
import "../../index.css";

const TIMEOUT = 20_000;
const wait = { timeout: TIMEOUT };
const soon = { timeout: 8_000 };
const card = (task: string) => page.getByRole("region", { name: new RegExp(`Helper to ${task}`) });
/** What a helper reports: the answer that reached it. */
const heard = (text: string) =>
  expect.element(page.getByText(`Helper heard ${text}`).first(), wait);

it(
  "answers several helpers from the Project chat, and each one hears its own answer",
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
    await page.viewport(1280, 1100);
    const router = getRouter(createMemoryHistory({ initialEntries: ["/projects"] }));
    await using _screen = await render(<AppRoot router={router} />, { router: false });
    // The first run questions would cover the chat.
    for (const title of [/Help improve Leonidas/, /Help keep Leonidas fast/])
      await page
        .getByRole("dialog", { name: title })
        .getByRole("button", { name: "Decline" })
        .click(wait);
    const start = page.getByRole("button", { name: "Start project chat" });
    await expect.element(start, wait).toBeVisible();
    // Not a mouse click: an update notice can lie over the button.
    (start.element() as HTMLElement).click();
    const composer = page.getByRole("textbox").first();
    await expect.element(composer, wait).toBeVisible();
    await userEvent.type(
      composer,
      "Start helpers: run ls -la; run rm notes.txt; ask color; run pwd",
    );
    await userEvent.keyboard("{Enter}");

    const tasks = ["run ls", "run rm", "ask color", "run pwd"];
    for (const task of tasks) await expect.element(card(task), wait).toBeVisible();
    expect(card("run rm").element().textContent).toContain("rm notes.txt");
    const projectChat = router.state.location.pathname;
    // Out of order, so an answer that went to the first helper in the list would show up below.
    await card("run rm").getByRole("button", { name: /^Deny/ }).click(soon);
    await expect.element(card("run rm"), wait).not.toBeInTheDocument();
    await card("ask color").getByRole("radio", { name: /Green/ }).click(soon);
    await card("ask color")
      .getByRole("button", { name: /^Send answer/ })
      .click(soon);
    await expect.element(card("ask color"), wait).not.toBeInTheDocument();
    await card("run ls")
      .getByRole("button", { name: /^Allow/ })
      .click(soon);
    await expect.element(card("run ls"), wait).not.toBeInTheDocument();

    await heard("decline for rm notes.txt").toBeInTheDocument();
    await heard("Green for color").toBeInTheDocument();
    await heard("accept for ls -la").toBeInTheDocument();

    // Answered in the helper's own chat: the card in the Project chat goes away by itself.
    await card("run pwd")
      .getByRole("link", { name: /Helper to run pwd/ })
      .click(soon);
    await vi.waitFor(() => expect(router.state.location.pathname).not.toBe(projectChat), wait);
    // The helper got the brief that was written for it, and not the message of the user.
    const brief = page.getByRole("region", { name: "Brief from Project Chat" });
    await expect.element(brief, wait).toBeVisible();
    expect(brief.element().textContent).toContain("run pwd");
    expect(document.body.textContent).not.toContain("run rm notes.txt; ask color");
    await page.getByRole("button", { name: "Approve", exact: true }).click(soon);
    await heard("accept for pwd").toBeInTheDocument();
    router.history.back();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(projectChat), wait);
    await heard("Green for color").toBeInTheDocument();
    await expect.element(card("run pwd"), wait).not.toBeInTheDocument();
  },
  TIMEOUT * 5,
);
