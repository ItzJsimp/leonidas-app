// End to end: the real app and the real server. Scripted `codex` processes start helpers through
// the app's own MCP tool, and each helper reports the answer that reached it. See test/e2e.
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { startProjectChat } from "../../../test/e2e/projectChat";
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
    await page.viewport(1280, 1100);
    await using app = await startProjectChat(
      "Start helpers: run ls -la; run rm notes.txt; ask color; run pwd",
      wait,
    );
    const { router } = app;

    const tasks = ["run ls", "run rm", "ask color", "run pwd"];
    for (const task of tasks) await expect.element(card(task), wait).toBeVisible();
    expect(card("run rm").element().textContent).toContain("rm notes.txt");
    const projectChat = router.state.location.pathname;
    // Out of order, so an answer that went to the first helper in the list would show up below.
    await card("run rm").getByRole("button", { name: /^Deny/ }).click(soon);
    await expect.element(card("run rm"), wait).not.toBeInTheDocument();
    // Helpers that finish together share one line without their texts, so hear each one first.
    await heard("decline for rm notes.txt").toBeInTheDocument();
    await card("ask color").getByRole("radio", { name: /Green/ }).click(soon);
    await card("ask color")
      .getByRole("button", { name: /^Send answer/ })
      .click(soon);
    await expect.element(card("ask color"), wait).not.toBeInTheDocument();
    await heard("Green for color").toBeInTheDocument();
    await card("run ls")
      .getByRole("button", { name: /^Allow/ })
      .click(soon);
    await expect.element(card("run ls"), wait).not.toBeInTheDocument();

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
    const helperPane = brief.element().closest("[data-split-leaf]");
    expect(helperPane?.textContent).not.toContain("run rm notes.txt; ask color");
    await page.getByRole("button", { name: "Approve", exact: true }).click(soon);
    await heard("accept for pwd").toBeInTheDocument();
    router.history.back();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(projectChat), wait);
    await heard("Green for color").toBeInTheDocument();
    await expect.element(card("run pwd"), wait).not.toBeInTheDocument();
  },
  TIMEOUT * 5,
);
