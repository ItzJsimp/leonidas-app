// End to end: when a chat follows the reply that arrives, and when it stays where the user reads.
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { E2E_TIMEOUT_MS, openChat } from "../../test/e2e/openChat";
import "../index.css";

const wait = { timeout: 30_000 };
// About 15 px of rounding and row padding separate "at the end" from "near it".
const NEAR = 60;

const timeline = () => document.querySelector<HTMLElement>(".messages-timeline-scroll")!;
const toEnd = () => {
  const node = timeline();
  return node.scrollHeight - node.clientHeight - node.scrollTop;
};
const scrollToEnd = () => page.getByRole("button", { name: "Scroll to end" });
const wheel = (y: number) => userEvent.wheel(timeline(), { delta: { y } });
const line = (index: number, of: number) =>
  page.getByText(`Line ${index} of ${of}.`, { exact: true });

/** How far the sent message sits below the top of the visible chat. */
function messageTop(text: string) {
  const row = [...timeline().querySelectorAll<HTMLElement>("*")].find(
    (node) => node.childElementCount === 0 && node.textContent === text,
  );
  if (row === undefined) throw new Error(`"${text}" is not in the chat`);
  return row.getBoundingClientRect().top - timeline().getBoundingClientRect().top;
}

/** Waits until the reply grew by about 8 more lines. */
async function moreText() {
  const before = timeline().scrollHeight;
  await vi.waitFor(() => expect(timeline().scrollHeight).toBeGreaterThan(before + 250), wait);
}

/** Opens a new chat and asks for a slow reply that is longer than the window. */
async function openSlowReply(lines: number) {
  const chat = await openChat();
  const ask = async (count: number) => {
    await userEvent.type(chat.composer, `Write ${count} lines`);
    await userEvent.keyboard("{Enter}");
  };
  await ask(lines);
  await expect.element(line(25, lines), { timeout: E2E_TIMEOUT_MS }).toBeInTheDocument();
  return { ...chat, ask };
}

describe("ChatView scrolling (e2e)", () => {
  it("keeps the sent message near the top while the reply grows below it", async () => {
    const { screen } = await openSlowReply(60);
    await using _screen = screen;
    const top = messageTop("Write 60 lines");
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(120);
    await moreText();
    expect(Math.abs(messageTop("Write 60 lines") - top)).toBeLessThan(3);
    expect(scrollToEnd().query()).toBeNull();
  });

  it("follows the reply after the user scrolls to the end", async () => {
    const { screen } = await openSlowReply(90);
    await using _screen = screen;
    await wheel(20_000);
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    await moreText();
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    expect(scrollToEnd().query()).toBeNull();
  });

  it("holds the place the user scrolled up to, and follows again from the button", async () => {
    const { screen } = await openSlowReply(110);
    await using _screen = screen;
    await wheel(20_000);
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    await wheel(-400);
    await expect.element(scrollToEnd(), wait).toBeVisible();
    const held = timeline().scrollTop;
    await moreText();
    expect(Math.abs(timeline().scrollTop - held)).toBeLessThan(3);

    await scrollToEnd().click();
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    await moreText();
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    expect(scrollToEnd().query()).toBeNull();
  });

  it("stops following when Page Up is pressed in the message box", async () => {
    const { screen, editor } = await openSlowReply(90);
    await using _screen = screen;
    await wheel(20_000);
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    editor.focus();
    await userEvent.keyboard("{PageUp}");
    await expect.element(scrollToEnd(), wait).toBeVisible();
    const held = timeline().scrollTop;
    await moreText();
    expect(Math.abs(timeline().scrollTop - held)).toBeLessThan(3);
  });

  it("brings a message sent while the user reads older text to the top", async () => {
    const { screen, ask } = await openSlowReply(40);
    await using _screen = screen;
    await expect.element(line(40, 40), wait).toBeInTheDocument();
    await wheel(20_000);
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    await wheel(-600);
    await expect.element(scrollToEnd(), wait).toBeVisible();

    await ask(30);
    await expect.element(line(5, 30), { timeout: E2E_TIMEOUT_MS }).toBeInTheDocument();
    await vi.waitFor(() => expect(messageTop("Write 30 lines")).toBeLessThan(120), wait);
    expect(messageTop("Write 30 lines")).toBeGreaterThanOrEqual(0);
    expect(scrollToEnd().query()).toBeNull();
  });

  it("opens at the last sent message when the user comes back to the chat", async () => {
    const { screen, router } = await openSlowReply(40);
    await using _screen = screen;
    await expect.element(line(40, 40), wait).toBeInTheDocument();
    await wheel(20_000);
    await vi.waitFor(() => expect(toEnd()).toBeLessThan(NEAR), wait);
    await wheel(-500);
    await expect.element(scrollToEnd(), wait).toBeVisible();

    const chat = router.state.location.href;
    await router.navigate({ to: "/" });
    await vi.waitFor(() => expect(router.state.location.href).not.toBe(chat), wait);
    await vi.waitFor(() => expect(line(25, 40).query()).toBeNull(), wait);
    await router.navigate({ href: chat });
    await vi.waitFor(() => expect(messageTop("Write 40 lines")).toBeLessThan(120), wait);
    expect(messageTop("Write 40 lines")).toBeGreaterThanOrEqual(0);
    await expect.element(scrollToEnd(), wait).toBeVisible();
  });
});
