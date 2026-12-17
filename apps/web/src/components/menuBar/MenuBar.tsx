import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "../../env";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { effectiveShortcutsForCommand, shortcutLabelForCommand } from "../../keybindings";
import { isMacPlatform } from "../../lib/utils";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuShortcut, MenuTrigger } from "../ui/menu";
import { keyboardInitForShortcut, MENUS, type MenuEntry } from "./menuBar.logic";

const COLLAPSED_KEY = "leonidas:menu-bar-collapsed";
const NO_DRAG = "[-webkit-app-region:no-drag]";

export function MenuBar() {
  const navigate = useNavigate();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const [collapsed, setCollapsed] = useLocalStorage(COLLAPSED_KEY, false, Schema.Boolean);
  const [openId, setOpenId] = useState<string | null>(null);
  const isMac = isMacPlatform(navigator.platform);

  const run = (entry: Exclude<MenuEntry, "separator">) => {
    if ("route" in entry) return void navigate({ to: entry.route });
    if ("reload" in entry) return window.location.reload();
    if ("edit" in entry) return void document.execCommand(entry.edit);
    const shortcut = effectiveShortcutsForCommand(keybindings, entry.command)[0];
    if (!shortcut) return;
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", keyboardInitForShortcut(shortcut, isMac)),
    );
  };

  if (collapsed) {
    // Out of the layout, so nothing shifts. no-drag keeps the Electron drag region from eating the click.
    return (
      <button
        type="button"
        aria-label="Show menu bar"
        className={`${NO_DRAG} fixed top-0 left-1/2 z-50 flex h-3 w-12 -translate-x-1/2 items-center justify-center rounded-b-md border border-t-0 bg-card/80 text-muted-foreground hover:text-foreground`}
        onClick={() => setCollapsed(false)}
      >
        <ChevronDownIcon className="size-3" />
      </button>
    );
  }

  return (
    <nav
      aria-label="Menu bar"
      className="flex h-8 shrink-0 items-center gap-0.5 border-b bg-card/60 text-sm"
      style={{
        // Leave room for the macOS traffic lights and the Windows caption buttons.
        paddingLeft: isElectron && isMac ? "var(--desktop-window-controls-inset, 90px)" : "0.5rem",
        paddingRight: isElectron && !isMac ? "9rem" : "0.5rem",
      }}
    >
      {MENUS.map((menu) => (
        <Menu
          key={menu.id}
          modal={false}
          open={openId === menu.id}
          onOpenChange={(open) => setOpenId(open ? menu.id : null)}
        >
          <MenuTrigger
            render={<Button variant="ghost" size="compact" className={NO_DRAG} />}
            // Once one menu is open, hovering a neighbour switches to it, like a native bar.
            onMouseEnter={() => openId !== null && setOpenId(menu.id)}
          >
            {menu.label}
          </MenuTrigger>
          <MenuPopup align="start" sideOffset={2} className="min-w-56">
            {menu.entries.map((entry, index) => {
              // Static list: a separator has no id, and the order never changes.
              // oxlint-disable-next-line react/no-array-index-key
              if (entry === "separator") return <MenuSeparator key={`${menu.id}-${index}`} />;
              const shortcut =
                "command" in entry ? shortcutLabelForCommand(keybindings, entry.command) : null;
              return (
                <MenuItem
                  key={entry.label}
                  disabled={"command" in entry && shortcut === null}
                  onClick={() => run(entry)}
                >
                  {entry.label}
                  {shortcut ? <MenuShortcut>{shortcut}</MenuShortcut> : null}
                </MenuItem>
              );
            })}
          </MenuPopup>
        </Menu>
      ))}
      <button
        type="button"
        aria-label="Hide menu bar"
        className={`${NO_DRAG} ml-1 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground`}
        onClick={() => setCollapsed(true)}
      >
        <ChevronUpIcon className="size-4" />
      </button>
      {/* Drag area ends short of the corner, so the top-right buttons stay clickable. */}
      <div
        className="h-full min-w-0 flex-1 [-webkit-app-region:drag]"
        style={{ marginRight: "9rem" }}
      />
    </nav>
  );
}
