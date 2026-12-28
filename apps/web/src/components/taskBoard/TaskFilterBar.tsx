import type { TaskBoardTaskPriority, TaskBoardTaskStatus } from "@t3tools/contracts";
import {
  ArrowUpDownIcon,
  ChevronDownIcon,
  EllipsisIcon,
  GroupIcon,
  KeyboardIcon,
  ListFilterIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { memo, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { ConditionalColor } from "./ConditionalColor";
import { OPEN_MODE_LABELS, OpenModeItems } from "./TaskOpenMode";
import { Kbd } from "~/components/ui/kbd";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { cn } from "~/lib/utils";

import { type OwnerLens, type OwnerLensOption } from "./owner.logic";
import { priorityLabel, statusLabel, type TaskFlag, type TaskSort } from "./taskBoard.logic";
import { TASK_COLUMNS, toggleColumn, type TaskColumn } from "./taskColumns.logic";
import type { CustomColumnInfo } from "./taskProperties.logic";
import { activeFacets, NO_FILTERS, type FacetId } from "./taskFilters.logic";
import {
  BOARD_GROUP_BYS,
  DEFAULT_TASKS_PREFS,
  activeFilterCount,
  type TaskListGroupBy,
  OPEN_MODE_VIEWS,
  openModeFor,
  type TasksPrefs,
  withOpenMode,
  type BoardGroupBy,
} from "./tasksPage.logic";
import { LayoutItems, TaskLayoutPicker } from "./TaskViewBar";
import type { TasksView } from "./tasksPage.logic";

const STATUS_CHIPS: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
];
const PRIORITIES: ReadonlyArray<TaskBoardTaskPriority> = ["critical", "high", "medium", "low"];
const FLAGS: ReadonlyArray<readonly [TaskFlag, string]> = [
  ["stale", "Stale, 21 days or more"],
  ["noGates", "No gates"],
];
const SORT_LABELS: Record<TaskSort, string> = {
  priority: "Priority",
  updated: "Recently updated",
  due: "Due date",
  title: "Title",
  manual: "Manual",
};
const GROUP_LABELS: Record<TaskListGroupBy, string> = {
  state: "State",
  owner: "Owner",
  project: "Project",
  status: "Status",
  priority: "Priority",
  due: "Due week",
  none: "None",
};

export type FilterProject = {
  readonly slug: string;
  readonly name: string;
  readonly open: number;
};

function toggled<T>(list: ReadonlyArray<T> | null, value: T, on: boolean): T[] | null {
  const next = on ? [...(list ?? []), value] : (list ?? []).filter((item) => item !== value);
  return next.length > 0 ? next : null;
}

type Patch = (patch: Partial<TasksPrefs>) => void;

/** The checkable values of one property. The Filter menu and each chip's menu share them. */
function FacetItems(props: {
  readonly id: FacetId;
  readonly prefs: TasksPrefs;
  readonly onChange: Patch;
  readonly projects: ReadonlyArray<FilterProject>;
  readonly owners: ReadonlyArray<OwnerLensOption>;
}) {
  const { prefs, onChange } = props;
  switch (props.id) {
    case "status":
      return STATUS_CHIPS.map((status) => (
        <MenuCheckboxItem
          key={status}
          checked={prefs.statuses?.includes(status) ?? false}
          onCheckedChange={(on) => onChange({ statuses: toggled(prefs.statuses, status, on) })}
        >
          {statusLabel(status)}
        </MenuCheckboxItem>
      ));
    case "priority":
      return PRIORITIES.map((priority) => (
        <MenuCheckboxItem
          key={priority}
          checked={prefs.priorities?.includes(priority) ?? false}
          onCheckedChange={(on) =>
            onChange({ priorities: toggled(prefs.priorities, priority, on) })
          }
        >
          {priorityLabel(priority)}
        </MenuCheckboxItem>
      ));
    case "project":
      return props.projects.map((project) => (
        <MenuCheckboxItem
          key={project.slug}
          checked={prefs.projects?.includes(project.slug) ?? false}
          onCheckedChange={(on) =>
            onChange({ projects: toggled(prefs.projects, project.slug, on) })
          }
        >
          <span className="min-w-0 flex-1 truncate">{project.name}</span>
          <span className="text-muted-foreground text-xs tabular-nums">{project.open}</span>
        </MenuCheckboxItem>
      ));
    case "owner":
      return (
        <MenuRadioGroup
          value={prefs.owner}
          onValueChange={(value) => onChange({ owner: value as OwnerLens })}
        >
          {props.owners.map((option) => (
            <MenuRadioItem key={option.lens} value={option.lens}>
              {option.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      );
    case "flag":
      return FLAGS.map(([flag, label]) => (
        <MenuCheckboxItem
          key={flag}
          checked={prefs.flag === flag}
          onCheckedChange={(on) => onChange({ flag: on ? flag : null })}
        >
          {label}
        </MenuCheckboxItem>
      ));
    case "shared":
      return (
        <MenuCheckboxItem
          checked={prefs.sharedOnly}
          onCheckedChange={(sharedOnly) => onChange({ sharedOnly })}
        >
          Only shared with collaborators
        </MenuCheckboxItem>
      );
  }
}

/** One icon-and-text control. It turns active only when its setting is on. */
function ControlButton(props: {
  readonly icon: ReactNode;
  readonly aria: string;
  readonly active?: boolean;
  readonly count?: number;
  /** A narrow pane gives the icon a larger target. */
  readonly narrow: boolean;
}) {
  // Icons alone, as a database toolbar has: the labels crowded the view tabs off the row.
  const counted = Boolean(props.count) && !props.narrow;
  return (
    <MenuTrigger
      render={
        <Button
          variant={props.active ? "secondary" : "ghost"}
          size={props.narrow ? "icon-lg" : counted ? "compact" : "icon-sm"}
          aria-label={props.aria}
          title={props.aria}
          className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        />
      }
    >
      {props.icon}
      {counted ? <span className="tabular-nums">{props.count}</span> : null}
    </MenuTrigger>
  );
}

/** The search box. A wide pane keeps it in the page header; a narrow one opens it under the tabs. */
export function TaskSearchField(props: {
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly className?: string;
}) {
  const { query } = props;
  return (
    <InputGroup className={cn("min-w-24", props.className)}>
      <InputGroupAddon>
        <SearchIcon aria-hidden className="size-3.5 text-muted-foreground" />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        size="sm"
        aria-label="Search tasks"
        aria-keyshortcuts="/"
        data-tasks-search
        placeholder="Search tasks"
        value={query}
        onChange={(event) => props.onQueryChange(event.target.value)}
      />
      {query ? (
        <InputGroupAddon align="inline-end">
          <Button
            variant="ghost"
            size="icon-tiny"
            aria-label="Clear search"
            onClick={() => props.onQueryChange("")}
          >
            <XIcon />
          </Button>
        </InputGroupAddon>
      ) : (
        <InputGroupAddon align="inline-end" className="max-sm:hidden">
          <Kbd>/</Kbd>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/**
 * The quiet controls on the right of the view bar: Filter, Sort, Group, Properties, the layout
 * picker and More. Each turns active, with a count for Filter, only when it is set.
 */
export const TaskControls = memo(function TaskControls(props: {
  readonly prefs: TasksPrefs;
  readonly query: string;
  readonly onPrefsChange: Patch;
  /** Search, Filter and Sort apply only to views that list tasks. */
  readonly showTools: boolean;
  readonly showGroupBy: boolean;
  readonly onFoldAll: (open: boolean) => void;
  readonly showClosedToggle: boolean;
  readonly projects: ReadonlyArray<FilterProject>;
  readonly owners: ReadonlyArray<OwnerLensOption>;
  readonly columns: ReadonlyArray<TaskColumn> | null;
  readonly onColumnsChange: (columns: ReadonlyArray<TaskColumn>) => void;
  /** The custom property columns in scope, shown and hidden. */
  readonly customColumns: ReadonlyArray<CustomColumnInfo & { readonly shown: boolean }>;
  readonly onCustomColumn: (key: string, show: boolean) => void;
  /** Null when the user cannot add a property here. */
  readonly onAddProperty: (() => void) | null;
  readonly view: TasksView;
  readonly onViewChange: (view: TasksView) => void;
  readonly onRefresh: () => void;
  readonly onHelp: () => void;
  /** A narrow pane shows icons only and moves Group, Properties and Layout into More. */
  readonly narrow: boolean;
}) {
  const { prefs, onPrefsChange } = props;
  const filterCount = activeFilterCount(prefs, "");
  const sortSet = prefs.sort !== DEFAULT_TASKS_PREFS.sort;
  // The Board keeps its own grouping; its columns are the statuses already.
  const onBoard = props.view === "board";
  const group = onBoard ? prefs.boardGroupBy : prefs.groupBy;
  const groupSet =
    group !== (onBoard ? DEFAULT_TASKS_PREFS.boardGroupBy : DEFAULT_TASKS_PREFS.groupBy);
  const groupOptions = onBoard
    ? BOARD_GROUP_BYS
    : (Object.keys(GROUP_LABELS) as ReadonlyArray<TaskListGroupBy>);
  const groupItems = (
    <MenuRadioGroup
      value={group}
      onValueChange={(value) => {
        if (!(value in GROUP_LABELS)) return;
        onPrefsChange(
          onBoard ? { boardGroupBy: value as BoardGroupBy } : { groupBy: value as TaskListGroupBy },
        );
      }}
    >
      {groupOptions.map((value) => (
        <MenuRadioItem key={value} value={value}>
          {GROUP_LABELS[value]}
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
  const builtIn = onBoard ? TASK_COLUMNS.filter(({ id }) => id !== "status") : TASK_COLUMNS;
  const shownColumns =
    builtIn.filter(({ id }) => props.columns?.includes(id)).length +
    props.customColumns.filter((column) => column.shown).length;
  const hiddenColumns = props.columns
    ? builtIn.length + props.customColumns.length - shownColumns
    : 0;
  const columnsLabel = onBoard ? "Show on cards" : "Show in Table";
  const columnItems = (
    <>
      {builtIn.map(({ id, label }) => (
        <MenuCheckboxItem
          key={id}
          checked={props.columns?.includes(id) ?? false}
          onCheckedChange={(show) =>
            props.onColumnsChange(toggleColumn(props.columns ?? [], id, show))
          }
        >
          {label}
        </MenuCheckboxItem>
      ))}
      {props.customColumns.map(({ id, label, shown }) => (
        <MenuCheckboxItem
          key={id}
          checked={shown}
          onCheckedChange={(show) => props.onCustomColumn(id, show)}
        >
          <span className="truncate">{label}</span>
        </MenuCheckboxItem>
      ))}
      {props.onAddProperty ? (
        <>
          <MenuSeparator />
          <MenuItem onClick={props.onAddProperty}>
            <PlusIcon aria-hidden />
            Add property
          </MenuItem>
        </>
      ) : null}
    </>
  );
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {props.showTools ? (
        <>
          <Menu>
            <ControlButton
              narrow={props.narrow}
              icon={<ListFilterIcon />}
              aria={filterCount > 0 ? `Filter, ${filterCount} active` : "Filter"}
              active={filterCount > 0}
              count={filterCount}
            />
            <MenuPopup align="end" className="min-w-52">
              {(
                [
                  ["status", "Status"],
                  ["priority", "Priority"],
                  ...(props.projects.length > 0 ? [["project", "Project"] as const] : []),
                  ["owner", "Owner"],
                  ["flag", "Flags"],
                ] as const
              ).map(([id, label]) => (
                <MenuGroup key={id}>
                  <MenuGroupLabel>{label}</MenuGroupLabel>
                  <FacetItems
                    id={id}
                    prefs={prefs}
                    onChange={onPrefsChange}
                    projects={props.projects}
                    owners={props.owners}
                  />
                  <MenuSeparator />
                </MenuGroup>
              ))}
              <FacetItems
                id="shared"
                prefs={prefs}
                onChange={onPrefsChange}
                projects={props.projects}
                owners={props.owners}
              />
            </MenuPopup>
          </Menu>
          <Menu>
            <ControlButton
              narrow={props.narrow}
              icon={<ArrowUpDownIcon />}
              aria={`Sort by ${SORT_LABELS[prefs.sort]}`}
              active={sortSet}
            />
            <MenuPopup align="end">
              <MenuGroup>
                <MenuGroupLabel>Sort by</MenuGroupLabel>
                <MenuRadioGroup
                  value={prefs.sort}
                  onValueChange={(value) => {
                    // A sort ends the do-next grouping, which has its own order (as a column-header sort
                    // does). Manual keeps it: rows move inside each group.
                    if (value in SORT_LABELS)
                      onPrefsChange({
                        sort: value as TaskSort,
                        ...(prefs.groupBy === "state" && value !== "manual"
                          ? { groupBy: "none" as const }
                          : {}),
                      });
                  }}
                >
                  {Object.entries(SORT_LABELS).map(([value, label]) => (
                    <MenuRadioItem key={value} value={value}>
                      {label}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
              </MenuGroup>
            </MenuPopup>
          </Menu>
          {props.showGroupBy && !props.narrow ? (
            <Menu>
              <ControlButton
                narrow={props.narrow}
                icon={<GroupIcon />}
                aria={group === "none" ? "Group tasks" : `Group by ${GROUP_LABELS[group]}`}
                active={groupSet}
              />
              <MenuPopup align="end">
                <MenuGroup>
                  <MenuGroupLabel>Group by</MenuGroupLabel>
                  {groupItems}
                </MenuGroup>
              </MenuPopup>
            </Menu>
          ) : null}
          {props.columns && !props.narrow ? (
            <Menu>
              <ControlButton
                narrow={props.narrow}
                icon={<SlidersHorizontalIcon />}
                aria="Properties"
                active={hiddenColumns > 0}
                count={hiddenColumns > 0 ? shownColumns : 0}
              />
              <MenuPopup align="end" className="min-w-44">
                <MenuGroup>
                  <MenuGroupLabel>{columnsLabel}</MenuGroupLabel>
                  {columnItems}
                </MenuGroup>
              </MenuPopup>
            </Menu>
          ) : null}
        </>
      ) : null}
      {props.view === "table" || props.view === "list" || props.view === "board" ? (
        <ConditionalColor
          prefs={prefs}
          onPrefsChange={onPrefsChange}
          customColumns={props.customColumns}
          narrow={props.narrow}
        />
      ) : null}
      {props.narrow ? null : <TaskLayoutPicker view={props.view} onChange={props.onViewChange} />}
      <Menu>
        <MenuTrigger
          render={
            <Button
              variant="ghost"
              size={props.narrow ? "icon-lg" : "icon-sm"}
              aria-label="More"
              className="pointer-coarse:size-11"
            />
          }
        >
          <EllipsisIcon />
        </MenuTrigger>
        <MenuPopup align="end" className="min-w-52">
          {props.narrow ? (
            <>
              <MenuGroup>
                <MenuGroupLabel>Layout</MenuGroupLabel>
                <LayoutItems view={props.view} onChange={props.onViewChange} />
              </MenuGroup>
              {props.showTools && props.showGroupBy ? (
                <MenuGroup>
                  <MenuGroupLabel>Group by</MenuGroupLabel>
                  {groupItems}
                </MenuGroup>
              ) : null}
              {props.showTools && props.columns ? (
                <MenuGroup>
                  <MenuGroupLabel>{columnsLabel}</MenuGroupLabel>
                  {columnItems}
                </MenuGroup>
              ) : null}
              <MenuSeparator />
            </>
          ) : null}
          {!props.narrow && OPEN_MODE_VIEWS.includes(props.view) ? (
            <MenuSub>
              <MenuSubTrigger>
                Open tasks in
                <span className="ms-auto me-1 text-muted-foreground text-xs">
                  {OPEN_MODE_LABELS[openModeFor(prefs, props.view)]}
                </span>
              </MenuSubTrigger>
              <MenuSubPopup className="min-w-40">
                <OpenModeItems
                  value={openModeFor(prefs, props.view)}
                  onChange={(mode) =>
                    onPrefsChange({ openIn: withOpenMode(prefs, props.view, mode).openIn })
                  }
                />
              </MenuSubPopup>
            </MenuSub>
          ) : null}
          {props.showClosedToggle ? (
            <MenuCheckboxItem
              checked={prefs.includeClosed}
              onCheckedChange={(includeClosed) => onPrefsChange({ includeClosed })}
            >
              Show closed tasks
            </MenuCheckboxItem>
          ) : null}
          {props.showGroupBy && group !== "none" ? (
            <>
              <MenuItem onClick={() => props.onFoldAll(false)}>Collapse all groups</MenuItem>
              <MenuItem onClick={() => props.onFoldAll(true)}>Expand all groups</MenuItem>
            </>
          ) : null}
          <MenuItem onClick={props.onRefresh}>
            <RefreshCwIcon />
            Refresh
          </MenuItem>
          <MenuItem onClick={props.onHelp}>
            <KeyboardIcon />
            Keyboard shortcuts
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
});

/**
 * The second row: one removable chip per filter that is set, plus "Add filter" and the match
 * count. It renders nothing until a filter is set.
 */
export const TaskFilterChips = memo(function TaskFilterChips(props: {
  readonly prefs: TasksPrefs;
  readonly onPrefsChange: Patch;
  readonly projects: ReadonlyArray<FilterProject>;
  readonly owners: ReadonlyArray<OwnerLensOption>;
  readonly shown: number;
  readonly total: number;
}) {
  const { prefs, onPrefsChange } = props;
  const facets = activeFacets(prefs, {
    project: (slug) => props.projects.find((project) => project.slug === slug)?.name ?? slug,
    owner: (lens) => props.owners.find((option) => option.lens === lens)?.label ?? "Someone",
  });
  if (facets.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="Active filters"
      className="flex min-w-0 shrink-0 items-center gap-2 overflow-x-auto border-b border-border px-3 py-1.5 [scrollbar-width:none]"
    >
      {facets.map((facet) => (
        <span
          key={facet.id}
          className="inline-flex h-7 shrink-0 items-center rounded-md border border-border bg-background text-xs pointer-coarse:h-9"
        >
          <Menu>
            <MenuTrigger
              render={
                <button
                  type="button"
                  aria-label={`${facet.label}: ${facet.value}. Change`}
                  className="inline-flex h-full cursor-pointer items-center gap-1 rounded-l-md pr-1 pl-2 outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                />
              }
            >
              <span className="text-muted-foreground">{facet.label}</span>
              <span className="max-w-40 truncate font-medium">{facet.value}</span>
              <ChevronDownIcon aria-hidden className="size-3 opacity-60" />
            </MenuTrigger>
            <MenuPopup align="start" className="min-w-48">
              <MenuGroupLabel>{facet.label} is any of</MenuGroupLabel>
              <FacetItems
                id={facet.id}
                prefs={prefs}
                onChange={onPrefsChange}
                projects={props.projects}
                owners={props.owners}
              />
            </MenuPopup>
          </Menu>
          <button
            type="button"
            aria-label={`Remove ${facet.label} filter`}
            className="inline-flex h-full min-w-6 cursor-pointer items-center justify-center rounded-r-md text-muted-foreground outline-none hover:bg-accent/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-w-9"
            onClick={() => onPrefsChange(facet.clear)}
          >
            <XIcon aria-hidden className="size-3" />
          </button>
        </span>
      ))}
      <Menu>
        <MenuTrigger
          render={
            <Button
              variant="ghost-muted"
              size="compact"
              className="shrink-0 pointer-coarse:min-h-9"
            />
          }
        >
          <PlusIcon />
          Add filter
        </MenuTrigger>
        <MenuPopup align="start" className="min-w-52">
          {(
            [
              ["status", "Status"],
              ["priority", "Priority"],
              ...(props.projects.length > 0 ? [["project", "Project"] as const] : []),
              ["owner", "Owner"],
              ["flag", "Flags"],
            ] as const
          ).map(([id, label]) => (
            <MenuGroup key={id}>
              <MenuGroupLabel>{label}</MenuGroupLabel>
              <FacetItems
                id={id}
                prefs={prefs}
                onChange={onPrefsChange}
                projects={props.projects}
                owners={props.owners}
              />
            </MenuGroup>
          ))}
        </MenuPopup>
      </Menu>
      <span
        aria-live="polite"
        className="ml-auto shrink-0 pl-2 text-muted-foreground text-xs tabular-nums"
      >
        {props.shown} of {props.total}
      </span>
      <Button
        variant="ghost-muted"
        size="compact"
        className="shrink-0 pointer-coarse:min-h-9"
        onClick={() => onPrefsChange(NO_FILTERS)}
      >
        Clear
      </Button>
    </div>
  );
});
