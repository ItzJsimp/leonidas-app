import { useLayoutEffect, useEffect, useState } from "react";

import { isElectron } from "../../env";
import { isMacPlatform } from "../../lib/utils";
import { useProjectsFirst } from "../projectChat/useProjectChat";
import { HistoryButtons } from "../twoState/HistoryButtons";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";
import { MENUS } from "./menuBar.logic";
import { MenuEntries } from "./MenuEntries";
import { useMenuBarHidden } from "./useMenuBarHidden";

const NO_DRAG = "[-webkit-app-region:no-drag]";

export function MenuBar() {
  const [hidden, setHidden] = useMenuBarHidden();
  const [openId, setOpenId] = useState<string | null>(null);
  const isMac = isMacPlatform(navigator.platform);
  const projectsFirst = useProjectsFirst();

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
      {/* The main column has its own pair next to its menu button. */}
      {projectsFirst ? null : <HistoryButtons />}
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
            <MenuEntries menu={menu} />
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
