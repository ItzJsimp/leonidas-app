import { useRouterState } from "@tanstack/react-router";
import { MenuIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Dialog } from "@base-ui/react/dialog";
import { useProjectsFirst } from "~/components/projectChat/useProjectChat";
import { Sheet, SheetPopup, SheetTitle, SheetDescription } from "~/components/ui/sheet";
import { useIsShortTouchScreen } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { AppRail, badgeText } from "./AppRail";
import { MainColumn } from "./MainColumn";
import { PhoneChatList, PhoneNewChatButton } from "./PhoneDrawerExtras";
import { railLinkLabel } from "./railItems";
import { Tip } from "./Tip";
import { useTwoStateCounts } from "./useTwoStateData";

/** The drawer opens once a rightward swipe travels this far and stays mostly horizontal. */
const SWIPE_OPEN_PX = 56;
const SWIPE_MAX_SLOPE = 0.6;
/** A swipe that starts this close to the left edge also blocks the iOS back gesture. */
const EDGE_SWIPE_ZONE_PX = 32;

/** True where a sideways swipe means something else: text fields, sliders, sheets and sideways scrollers. */
function ownsHorizontalSwipe(target: EventTarget | null): boolean {
  for (let node = target instanceof Element ? target : null; node; node = node.parentElement) {
    if (
      node.matches(
        'input, textarea, select, [contenteditable="true"], [role="slider"], [role="dialog"]',
      )
    )
      return true;
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflowX = getComputedStyle(node).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") return true;
    }
  }
  return false;
}

/**
 * The rail for a window under 728 px: a menu button pinned top-left opens it as a drawer. The
 * sheet keeps focus inside while open, closes on Escape and returns focus to the button.
 */
export function RailDrawer() {
  const [open, setOpen] = useState(false);
  const projectsFirst = useProjectsFirst();
  const popupRef = useRef<HTMLDivElement>(null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // The tab bar holds the one count while projects come first. A phone on its side has no tab bar.
  const shortTouchScreen = useIsShortTouchScreen();
  const tabBarCount = projectsFirst && !shortTouchScreen;
  const waiting = useTwoStateCounts().needsYou ?? 0;
  const needsYou = tabBarCount ? 0 : waiting;
  // Choosing an icon opens another page: the drawer has done its job.
  useEffect(() => setOpen(false), [pathname]);
  // A swipe right from anywhere opens the drawer, like the menu button. Fields, sliders and areas
  // that scroll sideways keep their own swipes.
  useEffect(() => {
    if (open) return;
    let start: { x: number; y: number } | null = null;
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      start =
        event.touches.length === 1 && touch && !ownsHorizontalSwipe(event.target)
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) return;
      const dx = touch.clientX - start.x;
      const dy = Math.abs(touch.clientY - start.y);
      // Mostly vertical: this is a scroll.
      if (dy > Math.abs(dx) * SWIPE_MAX_SLOPE && dy > 12) {
        start = null;
        return;
      }
      if (dx >= SWIPE_OPEN_PX) {
        start = null;
        setOpen(true);
      } else if (dx > 8 && start.x <= EDGE_SWIPE_ZONE_PX && event.cancelable) {
        // From the very edge, keep iOS from also going back while the swipe is ours.
        event.preventDefault();
      }
    };
    const onEnd = () => {
      start = null;
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd, { passive: true });
    document.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [open]);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {/* Pinned where the titlebar leaves room, like the settings sidebar button. */}
      {/* Hidden while open: it sits above the drawer and would cover the workspace switcher. */}
      <div
        className={cn(
          "pointer-events-none fixed top-[var(--workspace-controls-top)] left-[var(--workspace-controls-left)] z-50 flex h-[var(--workspace-topbar-height)] items-center",
          open && "invisible",
        )}
      >
        <Tip text="Open the menu">
          <Dialog.Trigger
            aria-label={railLinkLabel("Open the menu", needsYou)}
            className="pointer-events-auto relative inline-flex size-[var(--workspace-titlebar-control-size)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none [-webkit-app-region:no-drag]"
          >
            <MenuIcon aria-hidden className="size-4" />
            {needsYou > 0 ? (
              <span
                aria-hidden
                data-testid="menu-needs-you"
                className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full border-2 border-background bg-primary px-1 text-center text-3xs leading-3 font-semibold text-primary-foreground tabular-nums box-content"
              >
                {badgeText(needsYou)}
              </span>
            ) : null}
          </Dialog.Trigger>
        </Tip>
      </div>
      {/* Focus the drawer, not its first button, so that button's tooltip does not cover the menu. */}
      <SheetPopup
        ref={popupRef}
        initialFocus={popupRef}
        side="left"
        // oxlint-disable-next-line shadcn/no-restyle -- reduced motion must not slide the drawer
        className="max-w-80 outline-none motion-reduce:transition-none"
      >
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <SheetDescription className="sr-only">Open a page or switch workspace.</SheetDescription>
        {projectsFirst ? (
          <MainColumn onLeave={() => setOpen(false)} />
        ) : (
          <AppRail drawer drawerChats={<PhoneChatList />} drawerAction={<PhoneNewChatButton />} />
        )}
      </SheetPopup>
    </Sheet>
  );
}
