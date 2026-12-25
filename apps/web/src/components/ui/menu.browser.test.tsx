import { useState } from "react";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { act, render } from "../../../test/render";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./menu";

/** Leaves the real pointer where the menu opens, under the trigger. */
async function restPointerUnderTrigger() {
  const spot = document.createElement("div");
  spot.style.cssText = "position:fixed;left:90px;top:50px;width:2px;height:2px;z-index:9999";
  document.body.append(spot);
  await userEvent.hover(spot);
  spot.remove();
}

function Fixture({ controlled }: { controlled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "fixed", top: 0, left: 0 }}>
      <button type="button" onClick={() => setOpen(true)} style={{ position: "fixed", left: 250 }}>
        Open from elsewhere
      </button>
      <Menu {...(controlled ? { open, onOpenChange: setOpen } : {})}>
        <MenuTrigger style={{ width: 120, height: 24 }}>Actions</MenuTrigger>
        <MenuPopup align="start">
          <MenuItem>First</MenuItem>
          <MenuItem>Second</MenuItem>
          <MenuItem>Third</MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
}

const trigger = () => page.getByRole("button", { name: "Actions" });
const menu = () => page.getByRole("menu");

describe("menu focus after Escape", () => {
  it.each(["{ArrowDown}", "{ArrowUp}", "{Enter}", " "])(
    "returns to the trigger when %s opens it under a resting pointer",
    async (key) => {
      await restPointerUnderTrigger();
      await using _screen = await render(<Fixture controlled={false} />, { router: false });
      await act(() => (trigger().element() as HTMLElement).focus());
      await userEvent.keyboard(key);
      await expect.element(menu()).toBeVisible();
      expect(menu().element().matches(":hover")).toBe(true);
      await userEvent.keyboard("{Escape}");
      await expect.element(menu()).not.toBeInTheDocument();
      await expect.element(trigger()).toHaveFocus();
    },
  );

  it("returns to the trigger when the parent opens the menu", async () => {
    await restPointerUnderTrigger();
    await using _screen = await render(<Fixture controlled />, { router: false });
    const other = page.getByRole("button", { name: "Open from elsewhere" });
    await act(() => (other.element() as HTMLElement).focus());
    await userEvent.keyboard("{Enter}");
    await expect.element(menu()).toBeVisible();
    expect(menu().element().matches(":hover")).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(trigger()).toHaveFocus();
  });
});
