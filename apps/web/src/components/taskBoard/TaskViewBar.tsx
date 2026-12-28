import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpenIcon,
  CalendarDaysIcon,
  ChevronDownIcon,
  ColumnsIcon,
  EyeIcon,
  InboxIcon,
  LayoutDashboardIcon,
  ListIcon,
  RouteIcon,
  SunIcon,
  TableIcon,
  UserIcon,
} from "lucide-react";

import { Button } from "~/components/ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "~/components/ui/menu";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { rovingGroup } from "~/lib/rovingGroup";
import { PRESETS, type PresetId } from "./taskPresets.logic";
import type { TasksView } from "./tasksPage.logic";

const VIEW_OPTIONS: ReadonlyArray<{
  readonly view: TasksView;
  readonly label: string;
  readonly icon: typeof ListIcon;
}> = [
  { view: "table", label: "Table", icon: TableIcon },
  { view: "board", label: "Board", icon: ColumnsIcon },
  { view: "list", label: "List", icon: ListIcon },
  { view: "calendar", label: "Calendar", icon: CalendarDaysIcon },
  { view: "dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
  { view: "roadmap", label: "Roadmap", icon: RouteIcon },
];

/** Views with a tab of their own. The layout menu shows Table for them. */
const isRowsView = (view: TasksView) => view === "needs-you" || view === "review";

export const TAB_CLASS =
  "relative my-1.5 inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:my-0 pointer-coarse:min-h-11";
/** The view the page shows is a filled pill, so the tabs read as a row of saved pages. */
export const TAB_ON_CLASS = "bg-accent font-medium text-foreground";
export const TAB_OFF_CLASS = "text-muted-foreground hover:bg-accent/50 hover:text-foreground";

const PRESET_ICONS: Record<PresetId, typeof ListIcon> = {
  "all-open": BookOpenIcon,
  today: SunIcon,
  "my-work": UserIcon,
};

function ViewTab(props: {
  readonly icon: typeof ListIcon;
  readonly label: string;
  readonly count: number | null;
  readonly selected: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={props.selected}
      onClick={props.onClick}
      className={cn(TAB_CLASS, props.selected ? TAB_ON_CLASS : TAB_OFF_CLASS)}
    >
      <props.icon aria-hidden className="size-3.5" />
      {props.label}
      {/* A zero says nothing the user can act on. */}
      {!props.count ? null : (
        <span className="text-2xs text-muted-foreground tabular-nums">{props.count}</span>
      )}
    </button>
  );
}

/** The view tabs across the top: the local presets, the Daily review, and Needs you. */
export function TaskPresetTabs(props: {
  readonly active: PresetId | null;
  /** Null until the board has loaded, so no tab shows a 0 it never read. */
  readonly counts: Readonly<Record<PresetId, number>> | null;
  readonly onPick: (id: PresetId) => void;
  readonly review: {
    /** Null until the board has loaded. */
    readonly count: number | null;
    readonly active: boolean;
    readonly onOpen: () => void;
  };
  readonly needsYou: {
    readonly count: number;
    readonly active: boolean;
    readonly onOpen: () => void;
  };
}) {
  return (
    <div
      role="tablist"
      ref={rovingGroup}
      aria-label="Saved views"
      className="flex shrink-0 items-stretch"
    >
      {PRESETS.map(({ id, label }) => (
        <Fragment key={id}>
          {/* The Daily review sits where the "In review" preset was, before the user's own work. */}
          {id === "my-work" ? (
            <ViewTab
              icon={EyeIcon}
              label="Review"
              count={props.review.count}
              selected={props.review.active}
              onClick={props.review.onOpen}
            />
          ) : null}
          <ViewTab
            icon={PRESET_ICONS[id]}
            label={label}
            count={props.counts?.[id] ?? null}
            selected={props.active === id && !props.needsYou.active && !props.review.active}
            onClick={() => props.onPick(id)}
          />
        </Fragment>
      ))}
      <button
        type="button"
        role="tab"
        aria-selected={props.needsYou.active}
        data-tour="tasks-needs-you-tab"
        onClick={props.needsYou.onOpen}
        className={cn(TAB_CLASS, props.needsYou.active ? TAB_ON_CLASS : TAB_OFF_CLASS)}
      >
        <InboxIcon aria-hidden className="size-3.5" />
        Needs you
        {props.needsYou.count > 0 ? (
          <span
            aria-label={`${props.needsYou.count} waiting`}
            className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 font-medium text-2xs text-primary-foreground leading-4 tabular-nums"
          >
            {props.needsYou.count}
          </span>
        ) : null}
      </button>
    </div>
  );
}

/** The layout choices as menu items. The picker and the narrow More menu share them. */
export function LayoutItems(props: {
  readonly view: TasksView;
  readonly onChange: (view: TasksView) => void;
}) {
  return (
    <MenuRadioGroup
      value={isRowsView(props.view) ? "table" : props.view}
      onValueChange={(value) => props.onChange(value as TasksView)}
    >
      {VIEW_OPTIONS.map(({ view, label, icon: Icon }) => (
        <MenuRadioItem closeOnClick key={view} value={view}>
          <Icon aria-hidden />
          {label}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

/** Table, Board, List, Calendar, Dashboard, Roadmap: one quiet menu among the view controls. */
export function TaskLayoutPicker(props: {
  readonly view: TasksView;
  readonly onChange: (view: TasksView) => void;
}) {
  const view = isRowsView(props.view) ? "table" : props.view;
  const current = VIEW_OPTIONS.find((option) => option.view === view);
  const CurrentIcon = current?.icon ?? TableIcon;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="ghost"
            size="compact"
            aria-label={`Layout: ${current?.label ?? "Table"}`}
            data-tour="tasks-roadmap-tab"
            className="pointer-coarse:min-h-11"
          />
        }
      >
        <CurrentIcon />
        {current?.label ?? "Table"}
        <ChevronDownIcon className="opacity-60" />
      </MenuTrigger>
      <MenuPopup align="end">
        <LayoutItems view={props.view} onChange={props.onChange} />
      </MenuPopup>
    </Menu>
  );
}

/**
 * The tab strip. It scrolls sideways, shows a 24 px fade on each side that has more tabs, and
 * brings the selected tab into view when the selection changes.
 */
export function TabScroller(props: { readonly children: ReactNode; readonly watch: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const measure = () => {
    const element = ref.current;
    if (!element) return;
    setEdge({
      left: element.scrollLeft > 1,
      right: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
    });
  };
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measureNow = () => {
      setEdge({
        left: element.scrollLeft > 1,
        right: element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
      });
    };
    measureNow();
    const stops = [observeResize(element, measureNow)];
    if (element.firstElementChild) stops.push(observeResize(element.firstElementChild, measureNow));
    return () => stops.forEach((stop) => stop());
  }, []);
  const lastWatch = useRef<unknown>(undefined);
  useEffect(() => {
    if (lastWatch.current === props.watch) return;
    lastWatch.current = props.watch;
    ref.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ inline: "nearest", block: "nearest" });
    measure();
  });
  const fade = "pointer-events-none absolute inset-y-0 z-10 w-6 from-background to-transparent";
  return (
    <div className="relative min-w-0 flex-1">
      <div
        ref={ref}
        onScroll={measure}
        className="flex items-center overflow-x-auto [scrollbar-width:none]"
      >
        {props.children}
      </div>
      {edge.left ? <div aria-hidden className={cn(fade, "left-0 bg-linear-to-r")} /> : null}
      {edge.right ? <div aria-hidden className={cn(fade, "right-0 bg-linear-to-l")} /> : null}
    </div>
  );
}
