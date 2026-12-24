import {
  ArrowDownToLineIcon,
  ArrowLeftToLineIcon,
  ArrowRightToLineIcon,
  ArrowUpToLineIcon,
  CheckIcon,
  LayoutDashboardIcon,
  XIcon,
} from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import {
  LAYOUT_PRESET_IDS,
  LAYOUT_PRESET_LABELS,
  MAX_PANES,
  countLeaves,
  findNeighbor,
  matchPreset,
  type MoveDirection,
} from "../../splitLayout";
import { resolveShortcutCommand, shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useSplitLayoutStore } from "../../splitLayoutStore";
import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { LayoutGlyph } from "./LayoutGlyph";
import { useSplitPane } from "./splitPaneContext";
import { useSplitActions } from "./useSplitActions";

const SPLITS = [
  { side: "left", label: "Split left", Icon: ArrowLeftToLineIcon },
  { side: "right", label: "Split right", Icon: ArrowRightToLineIcon },
  { side: "top", label: "Split up", Icon: ArrowUpToLineIcon },
  { side: "bottom", label: "Split down", Icon: ArrowDownToLineIcon },
] as const;

const MOVES: ReadonlyArray<{ direction: MoveDirection; label: string }> = [
  { direction: "left", label: "Move left" },
  { direction: "right", label: "Move right" },
  { direction: "up", label: "Move up" },
  { direction: "down", label: "Move down" },
];

/**
 * The menu for a chat pane: split it, pick a ready-made layout, move it, or close it.
 * Works from the single-chat view too, where splitting is how a second pane first appears.
 */
export const SplitLayoutMenu = memo(function SplitLayoutMenu() {
  const { leafId } = useSplitPane();
  const root = useSplitLayoutStore((state) => state.root);
  const actions = useSplitActions();
  const canAddPane = Math.max(1, countLeaves(root)) < MAX_PANES && actions.routeTarget !== null;
  const activePreset = useMemo(() => matchPreset(root), [root]);
  const isSplit = root !== null && leafId !== null;
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const shortcut = shortcutLabelForCommand(keybindings, "chatPanes.toggle");
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // One menu per pane exists. Only the first on the page answers the shortcut.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (resolveShortcutCommand(event, keybindings) !== "chatPanes.toggle") return;
      if (document.querySelector("[data-chat-panes-trigger]") !== triggerRef.current) return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keybindings]);

  return (
    <Menu open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  aria-label="Chat panes"
                  data-chat-panes-trigger=""
                  ref={triggerRef}
                  className="shrink-0 [-webkit-app-region:no-drag]"
                />
              }
            />
          }
        >
          <LayoutDashboardIcon className="size-4" />
        </TooltipTrigger>
        <TooltipPopup side="bottom">Chat panes{shortcut ? ` (${shortcut})` : ""}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end" sideOffset={6}>
        <MenuGroup aria-label="Split this pane" className="flex justify-between gap-1">
          {SPLITS.map(({ side, label, Icon }) => (
            <MenuItem
              key={side}
              aria-label={label}
              title={label}
              className="flex-1 justify-center"
              disabled={!canAddPane}
              onClick={() => actions.splitPane(side, leafId ? { leafId } : undefined)}
            >
              <Icon />
            </MenuItem>
          ))}
        </MenuGroup>
        <MenuSeparator />
        <MenuSub>
          <MenuSubTrigger>Layouts</MenuSubTrigger>
          <MenuSubPopup>
            {LAYOUT_PRESET_IDS.map((preset) => (
              <MenuItem key={preset} onClick={() => actions.applyPreset(preset)}>
                <LayoutGlyph preset={preset} />
                <span className="min-w-0 flex-1">{LAYOUT_PRESET_LABELS[preset]}</span>
                {activePreset === preset ? <CheckIcon className="size-3.5" /> : null}
              </MenuItem>
            ))}
          </MenuSubPopup>
        </MenuSub>
        {isSplit ? (
          <>
            <MenuSeparator />
            {MOVES.map(({ direction, label }) => (
              <MenuItem
                key={direction}
                disabled={!findNeighbor(root, leafId, direction)}
                onClick={() => actions.movePane(leafId, direction)}
              >
                {label}
              </MenuItem>
            ))}
          </>
        ) : null}
        {isSplit ? (
          <>
            <MenuSeparator />
            <MenuItem onClick={() => actions.closePane(leafId)}>
              <XIcon /> Close pane
            </MenuItem>
            <MenuItem onClick={actions.collapse}>Close split view</MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
});
