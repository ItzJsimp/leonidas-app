import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { BellIcon } from "lucide-react";
import { useLayoutEffect } from "react";

import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useProjectsFirst } from "../projectChat/useProjectChat";
import { badgeText } from "../twoState/AppRail";
import { railLinkLabel } from "../twoState/railItems";
import { PhoneNewChatButton } from "../twoState/PhoneDrawerExtras";
import { DRAWER_BELOW_WIDTH } from "../twoState/shellLayout";
import { Tip } from "../twoState/Tip";
import { useTwoStateCounts } from "../twoState/useTwoStateData";
import { useViewportWidth } from "../twoState/useViewportWidth";
import { Button } from "../ui/button";
import { useClaimShellCorner, useShellCornerClaimed } from "./shellCornerHost";

/** The bell, unless the main column is on screen: its Notifications row holds the one count. */
const useCornerBell = () => !useProjectsFirst();

/**
 * The right end of the layout cluster on every page: the notifications bell. A page cluster that renders it with `claim` owns the corner.
 */
export function ShellCornerControls({ claim = false }: { readonly claim?: boolean }) {
  useClaimShellCorner(claim);
  // The phone's menu button carries the needs-you badge, so the bell makes room for New chat.
  const phone = useViewportWidth() < DRAWER_BELOW_WIDTH;
  const bell = useCornerBell();
  if (!phone && !bell) return null;
  return (
    <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
      {phone ? <PhoneNewChatButton /> : <NotificationsBell />}
    </div>
  );
}

/**
 * The app shell's copy, for pages with no cluster of their own (no chat open). While it shows,
 * `data-shell-corner` on the root lets page headers keep their right end clear of it.
 */
export function ShellCornerFallback() {
  const claimed = useShellCornerClaimed();
  const phone = useViewportWidth() < DRAWER_BELOW_WIDTH;
  const empty = !useCornerBell() && !phone;
  useLayoutEffect(() => {
    if (claimed) return;
    const root = document.documentElement;
    root.dataset.shellCorner = empty ? "empty" : "";
    return () => {
      delete root.dataset.shellCorner;
    };
  }, [claimed, empty]);
  if (claimed || empty) return null;
  return (
    <div
      className="fixed top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-[45] mr-px flex h-[var(--workspace-controls-height)] items-center [-webkit-app-region:no-drag]"
      data-workspace-titlebar-controls
    >
      <ShellCornerControls />
    </div>
  );
}

function NotificationsBell() {
  const count = useTwoStateCounts().needsYou ?? 0;
  const label = railLinkLabel("Notifications", count);
  const shortcut = shortcutLabelForCommand(
    useAtomValue(primaryServerKeybindingsAtom),
    "notifications.open",
  );
  return (
    <Tip text={shortcut ? `${label} (${shortcut})` : label}>
      {/* One size with or without a count: the count arrives after first paint, and a wider
          button would push the controls beside it. The badge sits on the corner instead. */}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        render={<Link to="/inbox" className="relative [-webkit-app-region:no-drag]" />}
      >
        <BellIcon className="size-4 shrink-0" />
        {count > 0 ? (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 min-w-4 rounded-full bg-warning px-1 text-center text-3xs leading-4 font-semibold text-background tabular-nums"
          >
            {badgeText(count)}
          </span>
        ) : null}
      </Button>
    </Tip>
  );
}
