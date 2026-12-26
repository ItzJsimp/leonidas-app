import { MenuIcon } from "lucide-react";

import { showColumnButton } from "../twoState/columnToggle";
import { Tip } from "../twoState/Tip";
import { useTwoStateStore } from "../twoState/twoStateStore";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuSub, MenuSubPopup, MenuSubTrigger, MenuTrigger } from "../ui/menu";
import { MENUS } from "./menuBar.logic";
import { MenuEntries } from "./MenuEntries";

/** File, Edit, View and the other menus of the menu bar in one button (Doop `AsUrPerv9Q`). */
export function MenuButton() {
  return (
    <Menu modal={false}>
      <Tip text="Menu">
        <MenuTrigger
          render={
            <Button
              variant="ghost-muted"
              size="icon"
              aria-label="Menu"
              className="[-webkit-app-region:no-drag]"
            />
          }
        >
          <MenuIcon aria-hidden />
        </MenuTrigger>
      </Tip>
      <MenuPopup
        align="start"
        className="min-w-44"
        // "Toggle sidebar" hides this button with the column, so the focus goes to the one that stays.
        finalFocus={() => (useTwoStateStore.getState().columnHidden ? showColumnButton() : true)}
      >
        {MENUS.map((menu) => (
          <MenuSub key={menu.id}>
            <MenuSubTrigger>{menu.label}</MenuSubTrigger>
            <MenuSubPopup className="min-w-56">
              <MenuEntries menu={menu} />
            </MenuSubPopup>
          </MenuSub>
        ))}
      </MenuPopup>
    </Menu>
  );
}
