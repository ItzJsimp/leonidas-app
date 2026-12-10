import { useAtomValue } from "@effect/atom-react";
import { LayoutPanelLeftIcon } from "lucide-react";
import { useLayoutEffect } from "react";

import { shortcutLabelForCommand } from "~/keybindings";
import { primaryServerKeybindingsAtom } from "~/state/server";

import { PhoneNewChatButton } from "../twoState/PhoneDrawerExtras";
import { DRAWER_BELOW_WIDTH, SPLIT_MIN_WIDTH } from "../twoState/shellLayout";
import { Tip } from "../twoState/Tip";
import { useTwoStateStore } from "../twoState/twoStateStore";
import { useViewportWidth } from "../twoState/useViewportWidth";
import { Toggle } from "../ui/toggle";
import { useClaimShellCorner, useShellCornerClaimed } from "./shellCornerHost";

/**
 * The right end of the layout cluster on every page: the split view toggle, and New chat on a
 * phone. A page cluster that renders it with `claim` owns the corner.
 */
export function ShellCornerControls({ claim = false }: { readonly claim?: boolean }) {
  useClaimShellCorner(claim);
  const phone = useViewportWidth() < DRAWER_BELOW_WIDTH;
  return (
    <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
      <SplitViewToggle />
      {phone ? <PhoneNewChatButton /> : null}
    </div>
  );
}

/**
 * The app shell's copy, for pages with no cluster of their own (no chat open). While it shows,
 * `data-shell-corner` on the root lets page headers keep their right end clear of it.
 */
export function ShellCornerFallback() {
  const claimed = useShellCornerClaimed();
  useLayoutEffect(() => {
    if (claimed) return;
    const root = document.documentElement;
    root.dataset.shellCorner = "";
    return () => {
      delete root.dataset.shellCorner;
    };
  }, [claimed]);
  if (claimed) return null;
  return (
    <div
      className="fixed top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-[45] mr-px flex h-[var(--workspace-topbar-height)] items-center [-webkit-app-region:no-drag]"
      data-workspace-titlebar-controls
    >
      <ShellCornerControls />
    </div>
  );
}

/** Shows the left page beside the chat. Hidden where the window is too narrow to split. */
function SplitViewToggle() {
  const split = useTwoStateStore((state) => state.split);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const wide = useViewportWidth() >= SPLIT_MIN_WIDTH;
  if (!wide) return null;
  const shortcut = shortcutLabelForCommand(keybindings, "layout.split");
  return (
    <Tip text={`Split view: show this page beside the chat${shortcut ? ` (${shortcut})` : ""}`}>
      <Toggle
        className="shrink-0 [-webkit-app-region:no-drag]"
        pressed={split}
        onPressedChange={(pressed) => useTwoStateStore.getState().setSplit(pressed)}
        aria-label="Split view"
        variant="ghost"
        size="sm"
      >
        <LayoutPanelLeftIcon className="size-4" />
      </Toggle>
    </Tip>
  );
}
