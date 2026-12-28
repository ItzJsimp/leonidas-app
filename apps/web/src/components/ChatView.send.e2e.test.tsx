// End to end: the real app, the real server and a replayed Codex turn. See test/e2e/serverSetup.ts.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { E2E_TURN_REPLY } from "../../test/e2e/config";
import { E2E_TIMEOUT_MS, openChat } from "../../test/e2e/openChat";
import "../index.css";

const wait = { timeout: E2E_TIMEOUT_MS };

describe("ChatView send (e2e)", () => {
  it(
    "sends a message and shows the provider's reply",
    async () => {
      const { screen, composer } = await openChat();
      await using _screen = screen;
      await userEvent.type(composer, "Say the fixture text.");
      await userEvent.keyboard("{Enter}");

      // The chat title in the sidebar repeats the message, so match the first copy.
      await expect.element(page.getByText("Say the fixture text.").first(), wait).toBeVisible();
      await expect.element(page.getByText(E2E_TURN_REPLY), wait).toBeVisible();
    },
    E2E_TIMEOUT_MS * 2,
  );

  it(
    "sends Codex feedback from a chat with a finished turn",
    async () => {
      const { screen, composer } = await openChat();
      await using _screen = screen;
      await userEvent.type(composer, "Say the fixture text.");
      await userEvent.keyboard("{Enter}");
      await expect.element(page.getByText(E2E_TURN_REPLY), wait).toBeVisible();

      await userEvent.type(composer, "/feedback e2e check");
      await userEvent.keyboard("{Escape}");
      await userEvent.keyboard("{Enter}");
      await expect.element(page.getByText("Feedback sent to OpenAI"), wait).toBeVisible();
    },
    E2E_TIMEOUT_MS * 3,
  );
});
