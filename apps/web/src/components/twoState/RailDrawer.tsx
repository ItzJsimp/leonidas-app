import { useRouterState } from "@tanstack/react-router";
import { MenuIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Dialog } from "@base-ui/react/dialog";
import { Sheet, SheetPopup, SheetTitle, SheetDescription } from "~/components/ui/sheet";
import { cn } from "~/lib/utils";

import { AppRail, badgeText } from "./AppRail";
import { onOpenPhoneDrawer } from "./phoneDrawerBus";
import { PhoneDrawerSearch, PhoneRecentChats } from "./PhoneDrawerExtras";
import { railLinkLabel } from "./railItems";
import { Tip } from "./Tip";
import { useTwoStateCounts } from "./useTwoStateData";

/**
 * The rail for a window under 728 px: a menu button pinned top-left opens it as a drawer. The
 * sheet keeps focus inside while open, closes on Escape and returns focus to the button.
 */
export function RailDrawer({ showButton = true }: { readonly showButton?: boolean }) {
  const [open, setOpen] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // The menu is the only way to Notifications on a phone, so a waiting agent shows here.
  const needsYou = useTwoStateCounts().needsYou ?? 0;
  // Choosing an icon opens another page: the drawer has done its job.
  useEffect(() => setOpen(false), [pathname]);
  // The tab bar's More tab opens the drawer.
  useEffect(() => onOpenPhoneDrawer(() => setOpen(true)), []);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {/* Pinned where the titlebar leaves room, like the settings sidebar button. */}
      {/* Hidden while open: it sits above the drawer and would cover the workspace switcher. */}
      {showButton ? (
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
      ) : null}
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
        <AppRail
          drawer
          drawerTop={<PhoneDrawerSearch onOpen={() => setOpen(false)} />}
          drawerBottom={<PhoneRecentChats />}
        />
      </SheetPopup>
    </Sheet>
  );
}
