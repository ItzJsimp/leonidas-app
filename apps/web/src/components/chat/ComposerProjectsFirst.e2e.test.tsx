// End to end: the real app and server, with projects first. See test/e2e/serverSetup.ts.
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { E2E_TURN_REPLY } from "../../../test/e2e/config";
import { startProjectChat } from "../../../test/e2e/projectChat";
import "../../index.css";

const wait = { timeout: 30_000 };
const left = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!.getBoundingClientRect().left;

it(
  "keeps the row under the box open, attach on the left and the model beside Send",
  async () => {
    await page.viewport(1366, 768);
    await using _app = await startProjectChat("Say the fixture text.", wait);
    await expect.element(page.getByText(E2E_TURN_REPLY).first(), wait).toBeVisible();
    await expect.element(page.getByRole("combobox", { name: "Choose permission" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: /^Reply style/ })).toBeVisible();

    const effort = document.querySelector("[data-chat-provider-model-picker-effort]");
    expect(effort?.closest('[data-chat-composer-actions="right"]')).not.toBeNull();
    expect(left('[aria-label="Add to your message"]')).toBeLessThan(
      left("[data-chat-provider-model-picker]"),
    );
    expect(left("[data-chat-provider-model-picker]")).toBeLessThan(left("[data-voice-slot]"));
  },
  wait.timeout * 2,
);
