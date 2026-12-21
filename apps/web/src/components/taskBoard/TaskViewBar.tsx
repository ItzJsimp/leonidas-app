import {
  CalendarDaysIcon,
  ChevronDownIcon,
  ColumnsIcon,
  InboxIcon,
  LayoutDashboardIcon,
  ListIcon,
  RouteIcon,
  SlidersHorizontalIcon,
  TableIcon,
} from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "~/components/ui/menu";
import { cn } from "~/lib/utils";
import { rovingGroup } from "~/lib/rovingGroup";
import { PRESETS, type PresetId } from "./taskPresets.logic";
import { TASK_COLUMNS, toggleColumn, type TaskColumn } from "./taskColumns.logic";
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

export const TAB_CLASS =
  "relative inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11";

/** The saved-view tabs across the top: four local presets, plus Needs you when requests wait. */
export function TaskPresetTabs(props: {
  readonly active: PresetId | null;
  /** Null until the board has loaded, so no tab shows a 0 it never read. */
  readonly counts: Readonly<Record<PresetId, number>> | null;
  readonly onPick: (id: PresetId) => void;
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
      {PRESETS.map(({ id, label }) => {
        const selected = props.active === id && !props.needsYou.active;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => props.onPick(id)}
            className={cn(
              TAB_CLASS,
              selected
                ? "font-medium text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
            {props.counts ? (
              <span className="text-2xs text-muted-foreground tabular-nums">
                {props.counts[id]}
              </span>
            ) : null}
          </button>
        );
      })}
      <button
        type="button"
        role="tab"
        aria-selected={props.needsYou.active}
        data-tour="tasks-needs-you-tab"
        onClick={props.needsYou.onOpen}
        className={cn(
          TAB_CLASS,
          props.needsYou.active
            ? "font-medium text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-primary"
            : "text-muted-foreground hover:text-foreground",
        )}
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

/**
 * Table, Board, List, Calendar, Dashboard, Roadmap. A row of tabs when the pane is wide, one menu
 * when it is not, so the row never crushes the controls beside it.
 */
export function TaskViewSwitcher(props: {
  readonly view: TasksView;
  readonly onChange: (view: TasksView) => void;
}) {
  const current = VIEW_OPTIONS.find((option) => option.view === props.view);
  const CurrentIcon = current?.icon ?? TableIcon;
  return (
    <>
      <div
        role="tablist"
        ref={rovingGroup}
        aria-label="View"
        className="hidden items-center gap-0.5 rounded-lg bg-muted p-0.5 @2xl/tasks:flex"
      >
        {VIEW_OPTIONS.map(({ view, label, icon: Icon }) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={props.view === view}
            data-tour={view === "roadmap" ? "tasks-roadmap-tab" : undefined}
            onClick={() => props.onChange(view)}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              props.view === view
                ? "bg-background font-medium text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon aria-hidden className="size-4" />
            {label}
          </button>
        ))}
      </div>
      <div className="@2xl/tasks:hidden">
        <Menu>
          <MenuTrigger
            render={<Button variant="outline" size="compact" aria-label="Change view" />}
          >
            <CurrentIcon />
            {current?.label ?? "View"}
            <ChevronDownIcon className="opacity-60" />
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuRadioGroup
              value={props.view}
              onValueChange={(value) => props.onChange(value as TasksView)}
            >
              {VIEW_OPTIONS.map(({ view, label, icon: Icon }) => (
                <MenuRadioItem closeOnClick key={view} value={view}>
                  <Icon aria-hidden />
                  {label}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>
      </div>
    </>
  );
}

/** Which Table properties show. The title always shows. */
export function TaskPropertiesMenu(props: {
  readonly columns: ReadonlyArray<TaskColumn>;
  readonly onChange: (columns: ReadonlyArray<TaskColumn>) => void;
}) {
  return (
    <Menu>
      <MenuTrigger render={<Button variant="ghost" size="compact" aria-label="Properties" />}>
        <SlidersHorizontalIcon />
        <span className="hidden sm:inline">Properties</span>
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-44">
        <MenuGroup>
          <MenuGroupLabel>Show in Table</MenuGroupLabel>
          {TASK_COLUMNS.map(({ id, label }) => (
            <MenuCheckboxItem
              key={id}
              checked={props.columns.includes(id)}
              onCheckedChange={(show) => props.onChange(toggleColumn(props.columns, id, show))}
            >
              {label}
            </MenuCheckboxItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
