import { Link, useLocation, useParams } from "@tanstack/react-router";
import {
  BellIcon,
  EllipsisIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  MessageSquareIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { resolveThreadRouteTarget } from "~/threadRoutes";
import { cn } from "~/lib/utils";

import { badgeText } from "./AppRail";
import { openPhoneDrawer } from "./phoneDrawerBus";
import { PHONE_TABS, phoneActiveTab } from "./phoneTabs";
import { activeRailId, railLinkLabel } from "./railItems";
import { useTwoStateStore } from "./twoStateStore";
import { useTwoStateCounts } from "./useTwoStateData";

const ICONS: Readonly<Record<string, LucideIcon>> = {
  chat: MessageSquareIcon,
  "command-center": LayoutDashboardIcon,
  tasks: ListChecksIcon,
  inbox: BellIcon,
};

const TAB_CLASS =
  "relative flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-3xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none";

/**
 * The phone's bottom tab bar: Chat, Home, Tasks, Alerts and More. More opens the menu drawer.
 * It sits at the bottom of the flex column, so the keyboard covers it like any bottom bar.
 */
export function PhoneTabBar() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const onChat = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params) !== null,
  });
  const lastThread = useTwoStateStore((state) => state.lastThread);
  const needsYou = useTwoStateCounts().needsYou ?? 0;
  const active = phoneActiveTab(activeRailId(pathname, onChat));
  const tone = (on: boolean) => (on ? "text-primary" : "text-muted-foreground");
  return (
    <nav
      aria-label="Tabs"
      data-slot="phone-tab-bar"
      className="flex shrink-0 items-stretch border-t border-border bg-card pb-safe select-none"
    >
      {PHONE_TABS.map((tab) => {
        const Icon = ICONS[tab.id] ?? MessageSquareIcon;
        const on = active === tab.id;
        const badge = tab.id === "inbox" ? needsYou : 0;
        const content = (
          <>
            <span className="relative">
              <Icon aria-hidden className="size-5.5" />
              {badge > 0 ? (
                <span
                  aria-hidden
                  data-testid="tab-needs-you"
                  className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-primary px-1 text-center text-3xs leading-4 font-semibold text-primary-foreground tabular-nums"
                >
                  {badgeText(badge)}
                </span>
              ) : null}
            </span>
            {tab.label}
          </>
        );
        const common = {
          className: cn(TAB_CLASS, tone(on)),
          "aria-current": on ? ("page" as const) : undefined,
          "aria-label": tab.id === "inbox" ? railLinkLabel("Alerts", badge) : tab.label,
        };
        // Chat returns to the last chat, as the rail does.
        return tab.id === "chat" && lastThread ? (
          <Link
            key={tab.id}
            to="/$environmentId/$threadId"
            params={{ environmentId: lastThread.environmentId, threadId: lastThread.threadId }}
            {...common}
          >
            {content}
          </Link>
        ) : (
          <Link key={tab.id} to={tab.to} {...common}>
            {content}
          </Link>
        );
      })}
      <button
        type="button"
        aria-label="More"
        onClick={openPhoneDrawer}
        className={cn(TAB_CLASS, tone(active === "more"))}
      >
        <EllipsisIcon aria-hidden className="size-5.5" />
        More
      </button>
    </nav>
  );
}
