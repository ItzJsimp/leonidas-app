import { useAtomValue } from "@effect/atom-react";
import type { KeybindingCommand } from "@t3tools/contracts";
import { PanelLeftIcon, SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { MenuButton } from "~/components/menuBar/MenuButton";
import { Button } from "~/components/ui/button";
import { isElectron } from "~/env";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";

import { toggleColumn } from "./columnToggle";
import { HistoryButtons } from "./HistoryButtons";
import { Tip } from "./Tip";

function ColumnButton({
  label,
  command,
  toggle,
  onClick,
  children,
}: {
  readonly label: string;
  readonly command: KeybindingCommand;
  readonly toggle?: "show" | "hide";
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  const shortcut = shortcutLabelForCommand(useAtomValue(primaryServerKeybindingsAtom), command);
  return (
    <Tip text={shortcut ? `${label} (${shortcut})` : label}>
      <Button
        variant="ghost-muted"
        size="icon"
        aria-label={label}
        data-column-toggle={toggle}
        className="[-webkit-app-region:no-drag]"
        onClick={onClick}
      >
        {children}
      </Button>
    </Tip>
  );
}

/** The top of the main column: the menus, back and forward, search, and the button that hides it. */
export function ColumnTop() {
  return (
    // Only this bar moves the window. A drag area over the whole column takes the clicks of chat rows.
    <div
      className={cn(
        "flex h-[var(--workspace-topbar-height)] shrink-0 items-center px-2",
        isElectron && "drag-region",
      )}
    >
      <MenuButton />
      <HistoryButtons />
      <span className="flex-1" />
      <ColumnButton
        label="Search"
        command="commandPalette.toggle"
        onClick={() => openCommandPalette()}
      >
        <SearchIcon aria-hidden />
      </ColumnButton>
      <ColumnButton
        label="Hide sidebar"
        command="sidebar.toggle"
        toggle="hide"
        onClick={toggleColumn}
      >
        <PanelLeftIcon aria-hidden />
      </ColumnButton>
    </div>
  );
}

/**
 * Brings the hidden column back. It takes no room of its own: page headers make room with
 * HIDDEN_COLUMN_INSET_CLASS. It starts below the menu bar when that shows.
 */
export function ShowColumnButton() {
  return (
    <div className="relative z-[45] w-0 shrink-0">
      <div className="absolute top-0 left-[var(--workspace-controls-left)] flex h-[var(--workspace-topbar-height)] items-center">
        <ColumnButton
          label="Show sidebar"
          command="sidebar.toggle"
          toggle="show"
          onClick={toggleColumn}
        >
          <PanelLeftIcon aria-hidden />
        </ColumnButton>
      </div>
    </div>
  );
}
