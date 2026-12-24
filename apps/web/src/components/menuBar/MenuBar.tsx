import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useLayoutEffect, useEffect, useState } from "react";

import { isElectron } from "../../env";
import { effectiveShortcutsForCommand, shortcutLabelForCommand } from "../../keybindings";
import { isMacPlatform } from "../../lib/utils";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuShortcut, MenuTrigger } from "../ui/menu";
import { useMenuBarHidden } from "./useMenuBarHidden";
import { keyboardInitForShortcut, MENUS, type MenuEntry } from "./menuBar.logic";

const NO_DRAG = "[-webkit-app-region:no-drag]";

export function MenuBar() {
  const navigate = useNavigate();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const [hidden, setHidden] = useMenuBarHidden();
  const [openId, setOpenId] = useState<string | null>(null);
  const isMac = isMacPlatform(navigator.platform);

  // A lone Alt press toggles the bar. Alt with another key (Alt+Tab, shortcuts) does not.
  useEffect(() => {
    let altAlone = false;
    const onKeyDown = (event: KeyboardEvent) => {
      altAlone = event.key === "Alt" && !event.repeat && !event.ctrlKey && !event.metaKey;
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Alt" && altAlone) setHidden((value) => !value);
      altAlone = false;
    };
    const reset = () => {
      altAlone = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", reset);
    window.addEventListener("pointerdown", reset);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", reset);
      window.removeEventListener("pointerdown", reset);
    };
  }, [setHidden]);

  // The top-right buttons move into this row while it shows.
  useLayoutEffect(() => {
    if (hidden) return;
    const root = document.documentElement;
    root.dataset.menuBar = "";
    return () => {
      delete root.dataset.menuBar;
    };
  }, [hidden]);

  const run = (entry: Exclude<MenuEntry, "separator">) => {
    if ("toggleBar" in entry) return void setHidden(true);
    if ("route" in entry) return void navigate({ to: entry.route });
    if ("reload" in entry) return window.location.reload();
    if ("edit" in entry) return void document.execCommand(entry.edit);
    const shortcut = effectiveShortcutsForCommand(keybindings, entry.command)[0];
    if (!shortcut) return;
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", keyboardInitForShortcut(shortcut, isMac)),
    );
  };

  if (hidden) return null;

  return (
    <nav
      aria-label="Menu bar"
      className="flex h-[var(--menu-bar-height)] shrink-0 items-center gap-0.5 border-b bg-card/60 text-sm"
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
                "command" in entry
                  ? shortcutLabelForCommand(keybindings, entry.command)
                  : "toggleBar" in entry
                    ? "Alt"
                    : null;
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
      {/* Drag area ends short of the corner, so the top-right buttons stay clickable. */}
      <div
        className="h-full min-w-0 flex-1 [-webkit-app-region:drag]"
        style={{ marginRight: "9rem" }}
      />
    </nav>
  );
}
