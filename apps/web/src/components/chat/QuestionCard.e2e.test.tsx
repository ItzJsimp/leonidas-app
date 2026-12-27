// End to end: the real app and the real server. A scripted `codex` asks three questions and reports
// what reached it. See test/e2e.
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { startProjectChat } from "../../../test/e2e/projectChat";
import "../../index.css";

const TIMEOUT = 20_000;
const wait = { timeout: TIMEOUT };
const soon = { timeout: 8_000 };
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const card = () => find("[data-pending-user-input-card]");
const answerBox = () => find("[data-pending-user-input-custom-input]");
const send = () => find("[data-pending-user-input-primary-action]");
const composer = () => find('[data-testid="composer-editor"]');
const question = (text: string) =>
  expect.element(page.getByText(text, { exact: true }).first(), wait).toBeVisible();

/** A real picture: a fake one cannot be read as an image. */
async function screenshotFile() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 8;
  canvas.getContext("2d")!.fillRect(0, 0, 8, 8);
  const blob = await new Promise<Blob>((done) => canvas.toBlob((value) => done(value!)));
  return new File([blob], "chat-options.png", { type: "image/png" });
}

it(
  "answers on a working composer with a pick, context and a screenshot",
  async () => {
    await page.viewport(1440, 900);
    await using _app = await startProjectChat("Goal: interview one", wait);
    await question("Which layout should the chat options use?");

    // The card sits on a complete message box.
    expect(composer().isContentEditable).toBe(true);
    expect(card().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      composer().getBoundingClientRect().top,
    );
    expect(card().textContent).not.toContain("A:");
    await page.screenshot({ path: "__screenshots__/question-1440-waiting.png" });

    // The empty message box gave up the focus, so a number key picks.
    await vi.waitFor(() => expect(document.activeElement).not.toBe(composer()));
    await userEvent.keyboard("1");
    await vi.waitFor(() => expect(card().querySelector('[aria-checked="true"]')).not.toBeNull());
    await userEvent.type(answerBox(), "Hide the branch without a repository");
    await userEvent.upload(
      card().querySelector<HTMLElement>('input[type="file"]')!,
      await screenshotFile(),
    );
    await vi.waitFor(
      () => expect(card().querySelector('[data-question-attachment="ready"]')).not.toBeNull(),
      wait,
    );
    await page.screenshot({ path: "__screenshots__/question-1440-answered.png" });
    await page.getByRole("button", { name: "Show or hide the side panel" }).first().click(soon);
    await page.viewport(1024, 768);
    await page.screenshot({ path: "__screenshots__/question-1024.png" });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(1024);
    await page.viewport(1440, 900);
    await userEvent.click(send(), soon);

    await question("How should icons look?");
    // The open card holds no count of other tray rows.
    expect(page.getByRole("button", { name: /other waiting rows/ }).query()).toBeNull();
    await page.screenshot({ path: "__screenshots__/question-1440-second.png" });
    await userEvent.type(answerBox(), "Something softer");
    await userEvent.keyboard("{Enter}");
    await question("How should motion look?");
    await new Promise((resolve) => setTimeout(resolve, 350));
    await page.getByRole("radio", { name: /Bold/ }).click(soon);
    await userEvent.click(send(), soon);

    const heard = page.getByText(/^Interview one heard/).first();
    await expect.element(heard, wait).toBeInTheDocument();
    const text = document.body.textContent;
    expect(text).toContain("Row under the box");
    expect(text).toContain("chat-options.png");
    expect(text).toContain("Something softer");
    expect(text).toContain("Bold");
    expect(text).toContain("Additional context: Layout: Hide the branch without a repository");
    expect(card()).toBeNull();
  },
  TIMEOUT * 5,
);

it(
  "skips the card for a message, and keeps the typed text and files in Saved drafts",
  async () => {
    await page.viewport(1440, 900);
    await using _app = await startProjectChat("Goal: interview two", wait);
    await question("Which layout should the chat options use?");
    await page.viewport(390, 844);
    // The project's side panel covers a phone until it closes.
    await vi.waitFor(async () => {
      if (find('[data-slot="sheet-viewport"][data-open]')) await userEvent.keyboard("{Escape}");
      expect(find('[data-slot="sheet-viewport"]')).toBeNull();
    }, wait);
    await page.getByRole("radio", { name: /plus menu/ }).click(soon);
    await page.screenshot({ path: "__screenshots__/question-390.png" });
    for (const button of card().querySelectorAll<HTMLElement>(
      "button:not([data-pending-user-input-step])",
    )) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      expect(box.right, button.outerHTML.slice(0, 120)).toBeLessThanOrEqual(390);
      // A small round button takes the tap through its `touch-hit` area.
      if (button.closest(".touch-hit") === null) {
        expect(box.height, button.outerHTML.slice(0, 120)).toBeGreaterThanOrEqual(44);
      }
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);

    // A thumb hits a progress segment anywhere in its 44 px, and never the Skip button's area.
    const second = find('[data-pending-user-input-step="1"]').getBoundingClientRect();
    const hit = document.elementFromPoint(second.left + 10, second.top + 40);
    expect(hit?.closest("[data-pending-user-input-step]")).not.toBeNull();

    await userEvent.type(answerBox(), "A note to keep");
    await userEvent.upload(
      card().querySelector<HTMLElement>('input[type="file"]')!,
      await screenshotFile(),
    );
    await vi.waitFor(
      () => expect(card().querySelector('[data-question-attachment="ready"]')).not.toBeNull(),
      wait,
    );
    await userEvent.click(composer(), soon);
    await userEvent.keyboard("Use tabs instead");
    await userEvent.keyboard("{Enter}");
    if (composer().textContent?.includes("Use tabs")) {
      await page
        .getByRole("button", { name: /^(Send|Steer)/ })
        .last()
        .click(soon);
    }

    const heard = page.getByText(/^Interview two heard/).first();
    await expect.element(heard, wait).toBeInTheDocument();
    const text = document.body.textContent;
    expect(text).toContain("the user sent a message instead of an answer");
    expect(text).toContain("then Use tabs instead");
    expect(text).not.toContain("Interview two heard B:");
    expect(card()).toBeNull();
    const saved = JSON.parse(localStorage.getItem("t3code:prompt-stash:v2") ?? "{}");
    const entry = (saved.state ?? saved).entries[0];
    expect(entry.prompt).toBe("Layout: A note to keep");
    expect(entry.attachments[0].name).toBe("chat-options.png");
  },
  TIMEOUT * 5,
);
