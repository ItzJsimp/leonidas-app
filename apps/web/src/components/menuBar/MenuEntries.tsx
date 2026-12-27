import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";

import { effectiveShortcutsForCommand, shortcutLabelForCommand } from "../../keybindings";
import { isMacPlatform } from "../../lib/utils";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { MenuItem, MenuSeparator, MenuShortcut } from "../ui/menu";
import { keyboardInitForShortcut, type MenuDefinition, type MenuEntry } from "./menuBar.logic";
import { useMenuBarHidden } from "./useMenuBarHidden";

/** The commands of one menu, for the menu bar and for the menu button of the main column. */
export function MenuEntries({ menu }: { readonly menu: MenuDefinition }) {
  const navigate = useNavigate();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const [barHidden, setBarHidden] = useMenuBarHidden();

  const run = (entry: Exclude<MenuEntry, "separator">) => {
    if ("toggleBar" in entry) return void setBarHidden((value) => !value);
    if ("route" in entry) return void navigate({ to: entry.route });
    if ("reload" in entry) return window.location.reload();
    if ("edit" in entry) return void document.execCommand(entry.edit);
    const shortcut = effectiveShortcutsForCommand(keybindings, entry.command)[0];
    if (!shortcut) return;
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent(
        "keydown",
        keyboardInitForShortcut(shortcut, isMacPlatform(navigator.platform)),
      ),
    );
  };

  return menu.entries.map((entry, index) => {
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
        {"toggleBar" in entry && barHidden ? "Show menu bar" : entry.label}
        {shortcut ? <MenuShortcut>{shortcut}</MenuShortcut> : null}
      </MenuItem>
    );
  });
}
