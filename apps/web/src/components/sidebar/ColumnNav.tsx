import { Link, useLocation, useParams } from "@tanstack/react-router";
import {
  ChevronRightIcon,
  EllipsisIcon,
  FolderPlusIcon,
  LayoutDashboardIcon,
  PinIcon,
  SquarePenIcon,
} from "lucide-react";
import type { MouseEvent as ReactMouseEvent } from "react";

import { useIsShortTouchScreen } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { GuideTip } from "~/teach/GuideTip";
import { NewDot } from "~/teach/Spotlight";
import { resolveThreadRouteTarget } from "~/threadRoutes";

import { badgeText, ICONS } from "../twoState/AppRail";
import { PHONE_TABS } from "../twoState/phoneTabs";
import {
  activeRailId,
  RAIL_GROUP_LABELS,
  railLinkLabel,
  railSections,
  type RailItem,
} from "../twoState/railItems";
import { Tip } from "../twoState/Tip";
import { useColumnTabs } from "../twoState/useColumnTabs";
import { useTwoStateCounts } from "../twoState/useTwoStateData";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import { PANEL_ROW_CLASS, PANEL_ROW_ICON_CLASS } from "./SidebarThreadHeader";

const ROW = cn(
  PANEL_ROW_CLASS,
  "cursor-pointer disabled:pointer-events-none disabled:opacity-64 max-sm:h-11 pointer-coarse:h-11 [-webkit-app-region:no-drag]",
);
const ON = "bg-sidebar-row-active hover:bg-sidebar-row-active";

function TabIcon({ item }: { readonly item: RailItem }) {
  const Icon = ICONS[item.id] ?? LayoutDashboardIcon;
  return <Icon aria-hidden className={PANEL_ROW_ICON_CLASS} />;
}

function NeedsYouCount({ count }: { readonly count: number }) {
  return count > 0 ? (
    <span
      aria-hidden
      className="ml-auto min-w-5 shrink-0 rounded-full bg-warning px-1.5 text-center text-2xs leading-4.5 font-semibold text-background tabular-nums"
    >
      {badgeText(count)}
    </span>
  ) : null;
}

/** The top of the main column: New chat, New project, the pinned tabs, and More for the others. */
export function ColumnNav(props: {
  /** The phone menu: its bottom bar already holds some of the tabs. */
  readonly phone: boolean;
  readonly newChatLabel: string;
  readonly newChatDisabled: boolean;
  readonly onNewChat: (event: ReactMouseEvent) => void;
  readonly onNewProject: () => void;
  /** Closes the phone menu. A link to the page that is already open changes no address. */
  readonly onLeave?: (() => void) | undefined;
}) {
  const { tabs, pinned, more, togglePin } = useColumnTabs();
  const needsYou = useTwoStateCounts().needsYou ?? 0;
  const pathname = useLocation({ select: (location) => location.pathname });
  const target = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params)?.kind ?? null,
  });
  const current = activeRailId(pathname, target !== null);
  const newChat = target === "draft" || pathname === "/";
  // A phone on its side has no bottom bar, so the menu keeps all pins.
  const bottomBar = !useIsShortTouchScreen() && props.phone;
  const shown = bottomBar
    ? pinned.filter((item) => !PHONE_TABS.some((tab) => tab.id === item.id))
    : pinned;
  const count = (item: RailItem) => (item.id === "inbox" ? needsYou : 0);
  const columns = railSections(more).reduce<ReturnType<typeof railSections>[]>(
    (halves, section, index) => {
      halves[index % 2] = [...halves[index % 2]!, section];
      return halves;
    },
    [[], []],
  );
  return (
    <div className="flex flex-col">
      <Tip text={props.newChatLabel}>
        <button
          type="button"
          data-usage-id="new_thread"
          data-rail-item="chat"
          aria-current={newChat ? "page" : undefined}
          disabled={props.newChatDisabled}
          onClick={(event) => {
            props.onLeave?.();
            props.onNewChat(event);
          }}
          className={cn(ROW, newChat && ON)}
        >
          <SquarePenIcon aria-hidden className={PANEL_ROW_ICON_CLASS} />
          New chat
        </button>
      </Tip>
      <button
        type="button"
        onClick={() => {
          props.onLeave?.();
          props.onNewProject();
        }}
        className={ROW}
      >
        <FolderPlusIcon aria-hidden className={PANEL_ROW_ICON_CLASS} />
        New project
      </button>
      {shown.map((item) => (
        <GuideTip key={item.id} guideId={item.id}>
          <Link
            to={item.to}
            data-rail-item={item.id}
            aria-label={railLinkLabel(item.label, count(item))}
            aria-current={item.id === current ? "page" : undefined}
            onClick={props.onLeave}
            className={cn(ROW, item.id === current && ON)}
          >
            <TabIcon item={item} />
            <span className="truncate">{item.label}</span>
            <NewDot featureId={item.id} />
            <NeedsYouCount count={count(item)} />
          </Link>
        </GuideTip>
      ))}
      <Menu>
        <MenuTrigger
          render={
            <button
              type="button"
              data-rail-item="more"
              className={cn(
                ROW,
                "data-popup-open:bg-sidebar-row-hover",
                more.some((item) => item.id === current) && ON,
              )}
            />
          }
        >
          <EllipsisIcon aria-hidden className={PANEL_ROW_ICON_CLASS} />
          More
          <ChevronRightIcon
            aria-hidden
            className="ml-auto size-3.5 shrink-0 text-(--sidebar-icon-color)"
          />
        </MenuTrigger>
        <MenuPopup side="right" align="start" sideOffset={8} className="sm:w-110">
          <div className="grid grid-cols-2 items-start gap-x-2">
            {columns.map((sections, index) => (
              <div key={index === 0 ? "left" : "right"} className="flex flex-col gap-2">
                {sections.map((section) => (
                  <MenuGroup key={section.group}>
                    <MenuGroupLabel>{RAIL_GROUP_LABELS[section.group]}</MenuGroupLabel>
                    {section.items.map((item) => (
                      <MenuItem
                        key={item.id}
                        aria-label={railLinkLabel(item.label, count(item))}
                        aria-current={item.id === current ? "page" : undefined}
                        onClick={props.onLeave}
                        render={<Link to={item.to} />}
                        className={item.id === current ? "bg-accent/60" : undefined}
                      >
                        <TabIcon item={item} />
                        <span className="truncate">{item.label}</span>
                        <NewDot featureId={item.id} />
                        <NeedsYouCount count={count(item)} />
                      </MenuItem>
                    ))}
                  </MenuGroup>
                ))}
              </div>
            ))}
          </div>
          {more.length > 0 ? <MenuSeparator /> : null}
          <MenuSub>
            <MenuSubTrigger>
              <PinIcon />
              Change pinned tabs
            </MenuSubTrigger>
            <MenuSubPopup>
              {tabs.map((item) => (
                <MenuCheckboxItem
                  key={item.id}
                  checked={pinned.includes(item)}
                  onCheckedChange={(on) => togglePin(item.id, on)}
                >
                  {item.label}
                </MenuCheckboxItem>
              ))}
            </MenuSubPopup>
          </MenuSub>
        </MenuPopup>
      </Menu>
    </div>
  );
}
