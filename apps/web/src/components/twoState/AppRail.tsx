import type { ContextMenuItem } from "@t3tools/contracts";
import { Link, useLocation, useParams } from "@tanstack/react-router";
import {
  AudioLinesIcon,
  BellIcon,
  BookAIcon,
  BotIcon,
  MailIcon,
  BrainIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  ClapperboardIcon,
  FolderKanbanIcon,
  GaugeIcon,
  ImageIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  LayoutGridIcon,
  LibraryIcon,
  ListChecksIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  MicIcon,
  NotebookPenIcon,
  PaperclipIcon,
  RadarIcon,
  SettingsIcon,
  ShieldAlertIcon,
  SunIcon,
  TerminalSquareIcon,
  UsersIcon,
  WalletIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import { APP_VERSION_LABEL } from "~/branding";
import { openReleaseHistoryDialog } from "~/components/desktop/ReleaseHistoryDialog";
import { SidebarUpdatePill } from "~/components/sidebar/SidebarUpdatePill";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { ScrollArea } from "~/components/ui/scroll-area";
import { SidebarMenu } from "~/components/ui/sidebar";
import { WorkspaceMenu } from "~/components/workspace/WorkspaceSwitcher";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import {
  useWorkspacePictures,
  WorkspacePicture,
  WorkspaceTypeChip,
} from "~/components/workspace/WorkspacePicture";
import { isElectron } from "~/env";
import { rowsAfter, toggleGroupWithMotion } from "~/lib/collapseMotion";
import { cn, isMacPlatform } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { GuideTip } from "~/teach/GuideTip";
import { guideFor, guideName } from "~/teach/guides";
import { NewDot } from "~/teach/Spotlight";
import { useAiName } from "~/teach/useAiName";
import { resolveThreadRouteTarget } from "~/threadRoutes";

import {
  activeRailId,
  badgeAnnouncement,
  isRailGroupOpen,
  RAIL_GROUP_LABELS,
  railLinkLabel,
  railSections,
  type RailGroup,
  type RailItem,
} from "./railItems";
import { RailResizer } from "./RailResizer";
import { Tip } from "./Tip";
import { useRailItems } from "./useRailItems";
import { useTwoStateStore } from "./twoStateStore";
import { useTwoStateCounts } from "./useTwoStateData";

export const ICONS: Readonly<Record<string, LucideIcon>> = {
  "command-center": RadarIcon,
  chat: MessageSquareIcon,
  scribe: MicIcon,
  meetings: AudioLinesIcon,
  inbox: BellIcon,
  mail: MailIcon,
  today: SunIcon,
  tasks: ListChecksIcon,
  projects: FolderKanbanIcon,
  memory: BrainIcon,
  library: LibraryIcon,
  content: MegaphoneIcon,
  deals: ClapperboardIcon,
  images: ImageIcon,
  files: PaperclipIcon,
  words: BookAIcon,
  automations: ZapIcon,
  subagents: BotIcon,
  team: UsersIcon,
  developer: TerminalSquareIcon,
  usage: GaugeIcon,
  settings: SettingsIcon,
  "trading-dashboard": LayoutDashboardIcon,
  "trading-journal": NotebookPenIcon,
  "trading-accounts": LandmarkIcon,
  "trading-risk": ShieldAlertIcon,
  "trading-money": WalletIcon,
  "trading-crew": UsersIcon,
};

const TARGET_CLASS =
  "relative inline-flex h-9 w-full shrink-0 touch-hit items-center justify-start gap-3 rounded-lg border border-transparent px-2.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none [-webkit-app-region:no-drag]";
// The current page takes the action color on a faint tint (DESIGN.md "Rail").
const ACTIVE_CLASS = "border-transparent bg-primary/14 text-primary hover:text-primary";
const CONTROL_CLASS =
  "inline-flex shrink-0 touch-hit items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none [-webkit-app-region:no-drag]";

const DOCK_CLASS =
  "flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg border border-transparent text-3xs font-medium text-muted-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [-webkit-app-region:no-drag]";

/** "99+" past 99, so the badge stays small. */
export const badgeText = (count: number) => (count > 99 ? "99+" : String(count));

/**
 * The only app navigation: a wide list with names beside the icons (Jake's pick, 2026-12-10).
 * The workspace picker sits on top. Chat and Command Center always show. Every other group has a
 * heading that opens and closes it. `drawer` is the narrow-window sheet. Chat opens the last chat,
 * else the chat start page.
 */
export function AppRail({
  drawer = false,
  drawerChats,
  drawerAction,
}: {
  readonly drawer?: boolean;
  /** Phone drawer only: the chat list, which fills the drawer. */
  readonly drawerChats?: ReactNode;
  /** Phone drawer only: the button beside the workspace name. */
  readonly drawerAction?: ReactNode;
}) {
  const lastThread = useTwoStateStore((state) => state.lastThread);
  const railWidth = useTwoStateStore((state) => state.railWidth);
  const setRailWidth = useTwoStateStore((state) => state.setRailWidth);
  // The width while the edge is being dragged. The saved width changes once, on release.
  const [draftWidth, setDraftWidth] = useState<number | null>(null);
  const width = draftWidth ?? railWidth;
  // Same number as the Needs you tile and card: the badge counts what needs you.
  const unread = useTwoStateCounts().needsYou;
  const pathname = useLocation({ select: (location) => location.pathname });
  const onChat = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params) !== null,
  });
  const { main, bottom, pinned, pinnable, togglePin } = useRailItems();
  const current = activeRailId(pathname, onChat);
  // The drawer shows the chats. "All" puts every tab in their place.
  const [showAllTabs, setShowAllTabs] = useState(false);
  // Right-click pins a tab to the chat panel. The drawer has no chat panel, so it has no pin menu.
  const pinFor = (item: RailItem): RailPin | null =>
    drawer || !pinnable.some((entry) => entry.id === item.id)
      ? null
      : {
          on: pinned.some((entry) => entry.id === item.id),
          toggle: (on) => togglePin(item.id, on),
        };
  const renderItem = (item: RailItem) => (
    <RailLink
      key={item.id}
      item={item}
      current={item.id === current}
      lastThread={lastThread}
      badge={item.id === "inbox" ? (unread ?? 0) : 0}
      pin={pinFor(item)}
    />
  );
  // A Trading workspace has no Projects or Agents tab, so the icon row skips them.
  const drawerLink = (id: string) => {
    const item = [...main, ...bottom].find((entry) => entry.id === id);
    if (!item) return null;
    const Icon = ICONS[item.id] ?? LayoutDashboardIcon;
    return (
      <Link
        to={item.to}
        data-rail-item={item.id}
        aria-current={item.id === current ? "page" : undefined}
        className={cn(DOCK_CLASS, item.id === current && ACTIVE_CLASS)}
      >
        <Icon aria-hidden className="size-5" />
        {item.label}
      </Link>
    );
  };
  const versionButton = (
    <Tip text="Version of Leonidas. Select to see what changed in each update.">
      <button
        type="button"
        onClick={openReleaseHistoryDialog}
        className={cn(
          "shrink-0 rounded-lg text-muted-foreground tabular-nums outline-hidden ring-ring transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset [-webkit-app-region:no-drag]",
          "h-7 px-2.5 text-left text-xs",
        )}
      >
        v{APP_VERSION_LABEL} · what changed
      </button>
    </Tip>
  );
  return (
    <nav
      aria-label="Main"
      style={drawer ? undefined : { width, minWidth: width }}
      className={cn(
        "relative flex h-full shrink-0 flex-col gap-1 border-r border-border bg-card pb-2",
        // Empty rail space moves the window, as a title bar does. Its links and buttons stay clickable.
        isElectron && "drag-region",
        drawer ? "w-full px-2" : "px-2",
        isElectron && isMacPlatform(navigator.platform) ? "pt-10" : "pt-2",
      )}
    >
      {/* The drawer's close button sits at the top right: leave it room. */}
      <div className={cn("flex items-center gap-1", drawer && "pr-10")}>
        <WorkspacePicker needsYou={unread} />
        {drawer ? drawerAction : null}
      </div>
      <NeedsYouAnnouncer count={unread} />

      {drawer && !showAllTabs ? (
        <div className="flex min-h-0 flex-1 flex-col">{drawerChats}</div>
      ) : (
        /* The fade shows only on the edge that has more rows. Rows are links, so the list needs no tab stop. */

        <ScrollArea
          scrollFade
          // The fade is the cue for more rows. A scrollbar thumb here showed as a stray gray bar above Usage.
          hideScrollbars
          viewportTabIndex={-1}
          // A row is 38 px high: the fade must reach into the next row, or the cue is invisible.
          className="mt-1 w-full flex-1 [&_[data-slot=scroll-area-viewport]]:overflow-x-hidden [&_[data-slot=scroll-area-viewport]]:[--fade-size:3rem]"
        >
          <div className="flex flex-col gap-0.5">
            {drawer ? (
              <>
                {main.map((item, index) => (
                  <Fragment key={item.id}>
                    {main[index - 1]?.group !== item.group ? (
                      <p
                        aria-hidden
                        className={cn(
                          "px-2.5 pb-1 text-3xs font-semibold tracking-wider text-muted-foreground uppercase",
                          index === 0 ? "pt-1" : "pt-3",
                        )}
                      >
                        {RAIL_GROUP_LABELS[item.group]}
                      </p>
                    ) : null}
                    {renderItem(item)}
                  </Fragment>
                ))}
                {versionButton}
              </>
            ) : (
              railSections(main).map((section) =>
                section.group === "home" ? (
                  <Fragment key={section.group}>{section.items.map(renderItem)}</Fragment>
                ) : (
                  <RailSection
                    key={section.group}
                    group={section.group}
                    // A closed group still shows the page you are on and a tab that needs you.
                    keep={(item) => item.id === current || (item.id === "inbox" && !!unread)}
                    items={section.items}
                    renderItem={renderItem}
                  />
                ),
              )
            )}
          </div>
        </ScrollArea>
      )}
      <div className="flex flex-col gap-0.5">
        {drawer ? null : bottom.map(renderItem)}
        {/* Shows only while an update is on its way, directly under Settings. */}
        <SidebarMenu className="items-start empty:hidden">
          <SidebarUpdatePill className="ml-0" expanded />
        </SidebarMenu>
        {drawer ? (
          <div className="flex items-stretch gap-1 border-t border-border pt-1">
            {drawerLink("projects")}
            {drawerLink("subagents")}
            <button
              type="button"
              aria-label="All tabs"
              aria-expanded={showAllTabs}
              onClick={() => setShowAllTabs(!showAllTabs)}
              className={cn(DOCK_CLASS, showAllTabs && ACTIVE_CLASS)}
            >
              <LayoutGridIcon aria-hidden className="size-5" />
              All
            </button>
            {drawerLink("usage")}
            {drawerLink("settings")}
          </div>
        ) : null}
      </div>
      {drawer ? null : (
        <RailResizer
          width={width}
          onDrag={setDraftWidth}
          onChange={(next) => {
            setRailWidth(next);
            setDraftWidth(null);
          }}
        />
      )}
    </nav>
  );
}

/** Tells a screen reader when the count of things that need the user changes. */
export function NeedsYouAnnouncer({ count }: { readonly count: number | null }) {
  const [announcement, setAnnouncement] = useState("");
  const previous = useRef<number | null>(null);
  useEffect(() => {
    const text = badgeAnnouncement(previous.current, count);
    previous.current = count;
    if (text) setAnnouncement(text);
  }, [count]);
  return (
    <span role="status" aria-live="polite" className="sr-only">
      {announcement}
    </span>
  );
}

/** A heading that opens and closes its tabs. The app remembers the choice. */
export function RailSection({
  group,
  items,
  keep,
  renderItem,
}: {
  readonly group: RailGroup;
  readonly items: readonly RailItem[];
  readonly keep: (item: RailItem) => boolean;
  readonly renderItem: (item: RailItem) => ReactNode;
}) {
  const saved = useTwoStateStore((state) => state.railGroups[group]);
  const setRailGroup = useTwoStateStore((state) => state.setRailGroup);
  const open = isRailGroupOpen(group, saved);
  const guide = guideFor(`group-${group}`);
  const ai = useAiName();
  const heading = guide ? guideName(guide, ai) : RAIL_GROUP_LABELS[group];
  return (
    <>
      <GuideTip guideId={`group-${group}`}>
        <button
          type="button"
          aria-expanded={open}
          onClick={(event) => {
            const button = event.currentTarget;
            toggleGroupWithMotion({
              key: `rail-group:${group}`,
              expanding: !open,
              rows: () => rowsAfter(button, (row) => row.hasAttribute("data-rail-reveal")),
              stays: (row) => row.hasAttribute("data-rail-keep"),
              commit: () => setRailGroup(group, !open),
            });
          }}
          className={cn(
            CONTROL_CLASS,
            "mt-2 h-7 w-full justify-between gap-2 px-2.5 text-xs font-semibold",
          )}
        >
          <span className="min-w-0 truncate">{heading}</span>
          <ChevronRightIcon aria-hidden className={cn("size-3.5 shrink-0", open && "rotate-90")} />
        </button>
      </GuideTip>
      {/* Every row gets the same wrapper, so a row that stays never mounts again. */}
      {(open ? items : items.filter(keep)).map((item) => (
        <div key={item.id} data-rail-reveal="" data-rail-keep={keep(item) ? "" : undefined}>
          {renderItem(item)}
        </div>
      ))}
    </>
  );
}

interface RailPin {
  readonly on: boolean;
  readonly toggle: (on: boolean) => void;
}

/** Right-click a rail tab: pin it to the chat panel, or unpin it. The tab stays on the rail either way. */
function showPinMenu(event: ReactMouseEvent, pin: RailPin) {
  const api = readLocalApi();
  if (!api) return;
  event.preventDefault();
  const items: ContextMenuItem<"toggle-pin">[] = [
    { id: "toggle-pin", label: pin.on ? "Unpin from the chat panel" : "Pin to the chat panel" },
  ];
  void api.contextMenu.show(items, { x: event.clientX, y: event.clientY }).then((action) => {
    if (action === "toggle-pin") pin.toggle(!pin.on);
  });
}

function RailLink({
  item,
  current,
  lastThread,
  badge,
  pin,
}: {
  readonly item: RailItem;
  readonly current: boolean;
  readonly lastThread: ReturnType<typeof useTwoStateStore.getState>["lastThread"];
  readonly badge: number;
  readonly pin: RailPin | null;
}) {
  const Icon = ICONS[item.id] ?? LayoutDashboardIcon;
  const label = railLinkLabel(item.label, badge);
  const common = {
    "aria-label": label,
    // The first-launch tour lights up this tab.
    "data-rail-item": item.id,
    "aria-current": current ? ("page" as const) : undefined,
    onContextMenu: pin ? (event: ReactMouseEvent) => showPinMenu(event, pin) : undefined,
    className: cn(TARGET_CLASS, current && ACTIVE_CLASS),
  };
  const content: ReactNode = (
    <>
      <Icon aria-hidden className="size-5 shrink-0" />
      <span className="truncate text-sm">{item.label}</span>
      <NewDot featureId={item.id} />
      {badge > 0 ? (
        <span
          aria-hidden
          className="ml-auto min-w-4 rounded-full bg-warning px-1 text-center text-3xs leading-4 font-semibold text-background tabular-nums"
        >
          {badgeText(badge)}
        </span>
      ) : null}
    </>
  );
  return (
    <GuideTip guideId={item.id}>
      {item.id === "chat" && lastThread ? (
        <Link
          to="/$environmentId/$threadId"
          params={{ environmentId: lastThread.environmentId, threadId: lastThread.threadId }}
          {...common}
        >
          {content}
        </Link>
      ) : (
        <Link to={item.to} {...common}>
          {content}
        </Link>
      )}
    </GuideTip>
  );
}

/** The workspace picture, name and type. It opens the workspace menu. */
function WorkspacePicker({ needsYou }: { readonly needsYou: number | null }) {
  const { active } = useActiveAiosWorkspace();
  const { pictures } = useWorkspacePictures();
  const [open, setOpen] = useState(false);
  const name = active?.name ?? "Leonidas";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tip text={`Workspace: ${name}`}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label={`Workspace: ${name}. Switch workspace`}
              className={cn(
                CONTROL_CLASS,
                "text-foreground",
                "min-w-0 flex-1 justify-start gap-2.5 px-1.5 py-1",
              )}
            />
          }
        >
          <WorkspacePicture
            workspaceId={active?.id}
            name={name}
            pictures={pictures}
            className="size-8 rounded-lg border border-border text-xs"
          />
          <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
            <span className="w-full truncate text-left text-sm font-semibold">{name}</span>
            <WorkspaceTypeChip type={active?.type ?? "personal"} />
          </span>
          <ChevronsUpDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup side="bottom" align="start" className="w-80">
        <WorkspaceMenu needsYou={needsYou} onDone={() => setOpen(false)} />
      </PopoverPopup>
    </Popover>
  );
}
