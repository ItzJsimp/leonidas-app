import "../../index.css";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { act, render } from "../../../test/render";

vi.mock("@effect/atom-react", async (original) => ({
  ...(await original<object>()),
  useAtomValue: () => DEFAULT_RESOLVED_KEYBINDINGS,
}));
vi.mock("~/components/projectChat/useProjectChat", () => ({ useProjectsFirst: () => true }));

import { onOpenCommandPalette } from "~/commandPaletteBus";
import { ColumnTop, ShowColumnButton } from "./ColumnTop";
import { toggleColumn } from "./columnToggle";
import { useTwoStateStore } from "./twoStateStore";

/** Every command of the menu bar on 2026-12-26, before the menu button. */
const OLD_BAR = {
  File: ["New chat", "New chat without project", "Settings"],
  Edit: ["Undo", "Redo", "Cut", "Copy", "Paste", "Select all"],
  View: [
    "Toggle sidebar",
    "Toggle terminal",
    "Toggle preview",
    "Toggle right panel",
    // The bar starts hidden here, so its command reads "Show menu bar".
    "Show menu bar",
    "Reload",
  ],
  Chat: ["Find in chat", "Stop", "Previous chat", "Next chat", "Reopen closed view"],
  Tasks: ["Open tasks", "Notifications"],
  Tools: ["Command palette", "Capture", "Search project", "Usage"],
  Window: ["Swap layout"],
  Help: ["Send feedback"],
};

function Column() {
  const hidden = useTwoStateStore((state) => state.columnHidden);
  return (
    <div style={{ width: 264 }}>
      {hidden ? <ShowColumnButton /> : null}
      <div className={hidden ? "hidden" : undefined}>
        <ColumnTop />
      </div>
      <input aria-label="Message" />
    </div>
  );
}

const items = (popup: Element | undefined) =>
  [...(popup?.querySelectorAll("[role=menuitem]") ?? [])].map((item) =>
    [...item.childNodes]
      .filter((node) => !(node instanceof Element))
      .map((node) => node.textContent)
      .join(""),
  );
const popups = () => [
  ...document.querySelectorAll("[data-slot=menu-popup], [data-slot=menu-sub-content]"),
];

const renderColumn = () => {
  localStorage.clear();
  useTwoStateStore.setState({ columnHidden: false });
  return render(<Column />);
};

describe("ColumnTop", () => {
  it("lists every command of the old menu bar, with the keyboard alone", async () => {
    await page.viewport(1366, 768);
    await using _screen = await renderColumn();
    const menuButton = page.getByRole("button", { name: "Menu" });
    // The pointer may still rest where an earlier test left it, over a row of this menu.
    await userEvent.unhover(menuButton);
    await act(() => menuButton.element().focus());
    await userEvent.keyboard("{Enter}");
    const seen: Record<string, string[]> = {};
    for (const name of Object.keys(OLD_BAR)) {
      const row = page.getByRole("menuitem", { name, exact: true }).first();
      await expect.element(row).toHaveFocus();
      await userEvent.keyboard("{ArrowRight}");
      await vi.waitFor(() => expect(popups()).toHaveLength(2));
      seen[name] = items(popups()[1]);
      await userEvent.keyboard("{ArrowLeft}");
      await vi.waitFor(() => expect(popups()).toHaveLength(1));
      // The focus returns a moment after the submenu closes. A key before that goes nowhere.
      await expect.element(row).toHaveFocus();
      await userEvent.keyboard("{ArrowDown}");
    }
    expect(seen).toEqual(OLD_BAR);
  });

  it("runs a command as its shortcut", async () => {
    const keys = vi.fn();
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.isTrusted) keys(event.key, event.ctrlKey || event.metaKey);
    };
    window.addEventListener("keydown", onKeyDown);
    await using _screen = await renderColumn();
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: /^Toggle sidebar/ }).click();
    window.removeEventListener("keydown", onKeyDown);
    expect(keys).toHaveBeenCalledExactlyOnceWith("b", true);
  });

  it("goes back and forward through the pages, and turns off at each end", async () => {
    await using _screen = await renderColumn();
    const back = page.getByRole("button", { name: "Back" });
    const forward = page.getByRole("button", { name: "Forward" });
    history.pushState(null, "", "#one");
    history.pushState(null, "", "#two");
    await expect.element(forward).toBeDisabled();
    await back.click();
    await vi.waitFor(() => expect(location.hash).toBe("#one"));
    await expect.element(forward).toBeEnabled();
    await forward.click();
    await vi.waitFor(() => expect(location.hash).toBe("#two"));
    await expect.element(forward).toBeDisabled();
    await expect.element(back).toBeEnabled();
  });

  it("opens the search window", async () => {
    const opened = vi.fn();
    const stop = onOpenCommandPalette(opened);
    await using _screen = await renderColumn();
    await page.getByRole("button", { name: "Search" }).click();
    stop();
    expect(opened).toHaveBeenCalledOnce();
  });

  it("hides the column, brings it back, and keeps the keyboard focus on the button", async () => {
    await using _screen = await renderColumn();
    await page.getByRole("button", { name: "Hide sidebar" }).click();
    const show = page.getByRole("button", { name: "Show sidebar" });
    await expect.element(show).toHaveFocus();
    expect(page.getByRole("button", { name: "Menu" }).elements()).toHaveLength(0);
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("button", { name: "Hide sidebar" })).toHaveFocus();
  });

  it("leaves the focus in the message box when the shortcut hides the column", async () => {
    await using _screen = await renderColumn();
    const message = page.getByRole("textbox", { name: "Message" });
    await message.click();
    await act(() => toggleColumn());
    await expect.element(message).toHaveFocus();
    expect(useTwoStateStore.getState().columnHidden).toBe(true);
  });
});
