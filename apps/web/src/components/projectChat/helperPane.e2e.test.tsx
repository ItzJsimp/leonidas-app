// End to end: the real app and the real server, with one scripted helper. See test/e2e.
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { startProjectChat } from "../../../test/e2e/projectChat";
import "../../index.css";

const TIMEOUT = 20_000;
const wait = { timeout: TIMEOUT };
const soon = { timeout: 8_000 };
const panes = () => document.querySelectorAll("[data-split-leaf]").length;
const shot = (name: string) =>
  page.screenshot({ path: `../../../.vitest/helper-pane/${name}.png`, scale: "device" });

it(
  "opens a helper beside its Project chat, and Work comes back when it closes",
  async () => {
    await page.viewport(1440, 900);
    await using app = await startProjectChat("Start helpers: run pwd", wait);
    const ask = page.getByRole("region", { name: /Helper to run pwd/ });
    await expect.element(ask, wait).toBeVisible();
    const work = page.getByRole("region", { name: "Work", exact: true });
    await expect.element(work, wait).toBeVisible();
    const projectChat = app.router.state.location.pathname;
    // A notice about an AI service update lies over the panel.
    await page.getByRole("button", { name: "Dismiss notification" }).first().click(soon);
    await shot("1-work");

    // Not a mouse click: an update notice can lie over the row.
    const openFromWork = () => {
      const row = work.getByRole("button", { name: /Helper to run pwd/ }).first();
      (row.element() as HTMLElement).click();
    };
    openFromWork();
    await vi.waitFor(() => expect(app.router.state.location.pathname).not.toBe(projectChat), wait);
    await vi.waitFor(() => expect(panes()).toBe(2), wait);
    // The request shows once, in the helper, which takes the place of the Work panel.
    await expect.element(ask, wait).not.toBeInTheDocument();
    await expect.element(work, wait).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Approve", exact: true }), wait)
      .toBeVisible();
    await shot("2-beside");

    await page.getByRole("button", { name: "Close helper" }).click(soon);
    await vi.waitFor(() => expect(app.router.state.location.pathname).toBe(projectChat), wait);
    expect(panes()).toBe(1);
    await expect.element(work, wait).toBeVisible();
    await expect.element(ask, wait).toBeVisible();

    // A narrow window has no room for two chats, so the helper takes the whole view.
    await page.viewport(390, 844);
    await expect.element(work, wait).toBeVisible();
    openFromWork();
    await vi.waitFor(() => expect(app.router.state.location.pathname).not.toBe(projectChat), wait);
    expect(panes()).toBe(1);
    await expect
      .element(page.getByRole("button", { name: "Approve", exact: true }), wait)
      .toBeVisible();
    await shot("3-phone");
  },
  TIMEOUT * 5,
);
