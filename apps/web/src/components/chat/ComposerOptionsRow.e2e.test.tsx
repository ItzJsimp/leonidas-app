// End to end: the real app and server, with projects first. See test/e2e/serverSetup.ts.
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { startProjectChat } from "../../../test/e2e/projectChat";
import { E2E_TURN_REPLY } from "../../../test/e2e/config";
import "../../index.css";

const wait = { timeout: 30_000 };
const ROW_KEY = "t3code:composer-options-open";
const access = () => page.getByRole("combobox", { name: "Choose permission" });

it(
  "opens the row by keyboard, changes the access and keeps the row as the user left it",
  async () => {
    await page.viewport(1280, 800);
    localStorage.removeItem(ROW_KEY);
    {
      await using _app = await startProjectChat("Say the fixture text.", wait);
      await expect.element(page.getByText(E2E_TURN_REPLY).first(), wait).toBeVisible();
      const options = page.getByRole("button", { name: "Chat options, full access is on" });
      await expect.element(options, wait).toHaveAttribute("aria-expanded", "false");
      await expect.element(access()).not.toBeInTheDocument();

      (options.element() as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      await expect.element(access()).toBeVisible();
      await expect.element(page.getByRole("button", { name: /^Reply style/ })).toBeVisible();

      (access().element() as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      await page.getByRole("option", { name: /^Supervised/ }).click();
      await expect.element(access()).toHaveTextContent("Supervised");
    }
    expect(localStorage.getItem(ROW_KEY)).toBe("true");
    {
      await using _app = await startProjectChat("Say it again.", wait);
      await expect.element(access(), wait).toBeVisible();
      await page.getByRole("button", { name: "Chat options" }).click();
      await expect.element(access()).not.toBeInTheDocument();
    }
    expect(localStorage.getItem(ROW_KEY)).toBe("false");
  },
  wait.timeout * 3,
);
