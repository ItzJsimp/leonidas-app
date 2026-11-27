// Trial: confirm checker reports on shared Base UI popups with real browser input.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { Dialog, DialogPopup, DialogTitle, DialogTrigger } from "./dialog";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "./menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "./select";
import { Switch } from "./switch";

const focused = () => {
  const el = document.activeElement;
  return `${el?.tagName} role=${el?.getAttribute("role")} text=${el?.textContent?.slice(0, 30)}`;
};
const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
const log = (name: string, data: unknown) => console.log(`REAL ${name} ${JSON.stringify(data)}`);

describe("real input", () => {
  it("menu", async () => {
    await using _screen = await render(
      <Menu>
        <MenuTrigger>Actions</MenuTrigger>
        <MenuPopup>
          <MenuItem>Rename</MenuItem>
          <MenuItem>Delete</MenuItem>
        </MenuPopup>
      </Menu>,
    );
    const trigger = page.getByRole("button", { name: "Actions" }).element() as HTMLElement;
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await pause();
    const expanded = {
      attr: trigger.getAttribute("aria-expanded"),
      connected: trigger.isConnected,
      html: trigger.outerHTML.replace(/ class="[^"]*"/, ""),
      menus: document.querySelectorAll('[role="menu"]').length,
    };
    const opened = focused();
    await userEvent.keyboard("{End}");
    const end = focused();
    await userEvent.keyboard("{Home}");
    const home = focused();
    await userEvent.keyboard("{Escape}");
    await pause();
    log("menu", { expanded, opened, end, home, afterEscape: focused() });
  });

  it("dialog", async () => {
    await using _screen = await render(
      <Dialog>
        <DialogTrigger>Open</DialogTrigger>
        <DialogPopup>
          <DialogTitle>Settings</DialogTitle>
          <button type="button">Save</button>
        </DialogPopup>
      </Dialog>,
    );
    const trigger = page.getByRole("button", { name: "Open" }).element() as HTMLElement;
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    await pause();
    const opened = focused();
    await userEvent.keyboard("{Escape}");
    await pause();
    expect(document.body).toBeTruthy();
    log("dialog", {
      opened,
      stillOpen: !!document.querySelector('[role="dialog"]'),
      afterEscape: focused(),
    });
  });

  it("select", async () => {
    await using _screen = await render(
      <Select defaultValue="one">
        <SelectTrigger aria-label="Number">
          <SelectValue />
        </SelectTrigger>
        <SelectPopup>
          <SelectItem value="one">One</SelectItem>
          <SelectItem value="two">Two</SelectItem>
        </SelectPopup>
      </Select>,
    );
    (document.querySelector('[role="combobox"]') as HTMLElement).focus();
    await userEvent.keyboard("{ArrowDown}");
    await pause();
    const list = document.querySelector('[role="listbox"]');
    log("select", {
      opened: focused(),
      listName: list?.getAttribute("aria-label") ?? list?.getAttribute("aria-labelledby"),
    });
  });

  it("switch", async () => {
    await using _screen = await render(<Switch aria-label="Pause" />);
    const el = document.querySelector('[role="switch"]') as HTMLElement;
    el.focus();
    await userEvent.keyboard(" ");
    log("switch", { checkedAfterSpace: el.getAttribute("aria-checked") });
  });
});
