import { LegendList, type LegendListRef } from "@legendapp/list/react";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CalendarDaysIcon,
  ChevronDownIcon,
  CircleDotIcon,
  FlagIcon,
  FolderIcon,
  ListChecksIcon,
  MoveHorizontalIcon,
  PencilIcon,
  PlusIcon,
  TableIcon,
  TagIcon,
  TypeIcon,
  UserIcon,
} from "lucide-react";
import {
  useRef,
  type Dispatch,
  type KeyboardEvent,
  type PointerEvent,
  type SetStateAction,
} from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type { ColorRule } from "./colorRules.logic";
import { DataRow, type RowAction } from "./TaskDataRow";
import { useElementWidth } from "./useElementWidth";
import { RowDropLine } from "./TaskRowMove";
import { useRowReorder, type RowMove } from "./useRowReorder";
import { TasksEmpty, type TasksEmptyContext } from "./TaskEmptyStates";
import { type TaskSectionGroup, type TaskSort, type TaskView } from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import type { TaskListGroupBy } from "./tasksPage.logic";
import {
  COLUMN_MAX,
  COLUMN_MIN,
  fitColumns,
  isCustomColumn,
  gridTemplate,
  maxWidthFor,
  moveColumn,
  neighbor,
  orderColumns,
  resizeColumn,
  rowLayoutFor,
  TASK_COLUMNS,
  widthOf,
  type ColumnLayout,
  type RowLayout,
  type TaskColumn,
} from "./taskColumns.logic";
import {
  buildListGroups,
  flattenGroups,
  isGroupExpanded,
  nextTaskId,
  projectNameFor,
  projectNameIndex,
  sameMember,
  visibleTaskIds,
  type GroupOverrides,
  type ListGroup,
  type ListItem,
  type ListNavigationKey,
} from "./taskRows";

const NAV_KEYS: ReadonlySet<string> = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);
/** Edge drag and header drag need room; at this width and below the table keeps its fixed columns. */
const RESIZE_MIN_WIDTH = 900;
/** Arrow keys on a focused resize handle step the width by this much (px). */
const KEY_STEP = 16;
const DRAG_SLOP = 4;
const ROW_HEIGHT: Record<RowLayout, number> = { grid: 36, stacked: 62, card: 116 };
const COLUMN_ICON: Partial<Record<TaskColumn | "title", typeof TypeIcon>> = {
  title: TypeIcon,
  status: CircleDotIcon,
  priority: FlagIcon,
  project: FolderIcon,
  owner: UserIcon,
  due: CalendarDaysIcon,
  gates: ListChecksIcon,
};
/** The columns a header click can sort by, and the sort each one sets. */
const SORT_OF: Partial<Record<TaskColumn | "title", TaskSort>> = {
  title: "title",
  priority: "priority",
  due: "due",
};

function GroupRow({
  group,
  expanded,
  onToggle,
}: {
  readonly group: ListGroup;
  readonly expanded: boolean;
  readonly onToggle: (key: string) => void;
}) {
  return (
    <div role="row">
      <div role="cell">
        <button
          aria-expanded={expanded}
          className="sticky top-0 z-10 flex h-8 w-full cursor-pointer items-center gap-2 border-b bg-background px-3 text-left font-medium text-muted-foreground text-xs outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={() => onToggle(group.key)}
          type="button"
        >
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3.5 shrink-0", !expanded && "-rotate-90")}
          />
          <span className="truncate text-foreground">{group.label}</span>
          <Badge size="sm" variant="secondary">
            {group.count}
          </Badge>
          {group.hint ? (
            <span className="min-w-0 flex-1 truncate font-normal">{group.hint}</span>
          ) : null}
        </button>
      </div>
    </div>
  );
}

/** Opens the property form at an element: for a new property (`key` null) or one to change. */
export type EditProperty = (key: string | null, anchor: Element | null) => void;

type LayoutChange = (label: string, next: ColumnLayout) => void;

/**
 * The column header row. It stays above the scrolling rows, so it is always in view. Drag a
 * column edge to resize (only a guide line moves; the columns change on release, because
 * resizing every row live dropped frames). Drag a header to move it. The header menu has the same
 * actions without a mouse.
 */
function HeaderRow(props: {
  readonly template: string;
  readonly columns: ReadonlyArray<TaskColumn>;
  readonly sort: TaskSort;
  readonly sortable: boolean;
  readonly onSort: (sort: TaskSort) => void;
  /** How many columns the width pushed out; the title header says so. */
  readonly hidden: number;
  readonly layout: ColumnLayout;
  readonly tableWidth: number;
  readonly onLayoutChange: LayoutChange;
  readonly customLabels: ReadonlyMap<string, string>;
  /** Null when the user cannot change properties here. */
  readonly onEditProperty: EditProperty | null;
}) {
  const { layout, columns, onLayoutChange } = props;
  const rowRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const draggable = props.tableWidth > RESIZE_MIN_WIDTH;
  const labelOf = (id: TaskColumn) =>
    TASK_COLUMNS.find((entry) => entry.id === id)?.label ?? props.customLabels.get(id) ?? id;
  const { onEditProperty } = props;
  const cellOf = (id: TaskColumn) =>
    rowRef.current?.querySelector<HTMLElement>(`[data-col="${id}"]`) ?? null;

  const commitWidth = (id: TaskColumn, px: number) =>
    onLayoutChange(`Resized column: ${labelOf(id)}`, resizeColumn(layout, id, px));

  // Only the guide line moves during the drag; the grid changes once, on release.
  const startResize = (id: TaskColumn, event: PointerEvent<HTMLElement>) => {
    const guide = guideRef.current;
    const cell = cellOf(id);
    const row = rowRef.current;
    if (event.button !== 0 || !guide || !cell || !row) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const start = widthOf(layout, id);
    const max = maxWidthFor(props.tableWidth, columns, layout, id);
    const edge = cell.getBoundingClientRect().right - row.getBoundingClientRect().left;
    let next = start;
    const place = () => {
      guide.style.transform = `translateX(${edge + next - start}px)`;
    };
    // The line runs the whole height of the table, not just the header.
    guide.style.height = `${row.closest<HTMLElement>("[role=table]")?.clientHeight ?? 0}px`;
    guide.hidden = false;
    place();
    const move = (e: globalThis.PointerEvent) => {
      next = Math.min(max, Math.max(COLUMN_MIN, start + e.clientX - event.clientX));
      place();
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      guide.hidden = true;
      if (next !== start) commitWidth(id, next);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };

  const fit = (id: TaskColumn) => {
    const index = columns.indexOf(id) + 2;
    let wide = 0;
    for (const row of rowRef.current?.parentElement?.parentElement?.querySelectorAll(
      "[data-row-id]",
    ) ?? []) {
      wide = Math.max(wide, (row.children[index] as HTMLElement | undefined)?.scrollWidth ?? 0);
    }
    commitWidth(id, Math.max(wide, cellOf(id)?.scrollWidth ?? 0) + 8);
  };

  const startMove = (id: TaskColumn, event: PointerEvent<HTMLElement>) => {
    const row = rowRef.current;
    const drop = dropRef.current;
    if (event.button !== 0 || !draggable || !row || !drop) return;
    const x0 = event.clientX;
    const source = event.currentTarget;
    let target: TaskColumn | null = null;
    let active = false;
    const rowLeft = row.getBoundingClientRect().left;
    const move = (e: globalThis.PointerEvent) => {
      if (!active && Math.abs(e.clientX - x0) < DRAG_SLOP) return;
      if (!active) {
        active = true;
        source.setPointerCapture(event.pointerId);
        source.style.opacity = "0.5";
      }
      target = null;
      for (const column of columns) {
        const box = cellOf(column)?.getBoundingClientRect();
        if (box && e.clientX >= box.left && e.clientX <= box.right) {
          target = column;
          // The bar shows where the column lands: before a target on its right, after one on its left.
          const after = columns.indexOf(id) < columns.indexOf(column);
          drop.style.transform = `translateX(${(after ? box.right : box.left) - rowLeft - 1}px)`;
        }
      }
      drop.hidden = target === null || target === id;
    };
    const end = () => {
      source.removeEventListener("pointermove", move);
      source.removeEventListener("pointerup", end);
      source.removeEventListener("pointercancel", end);
      source.style.opacity = "";
      drop.hidden = true;
      // The click that follows a drag must not sort.
      moved.current = active;
      if (active) setTimeout(() => (moved.current = false), 0);
      if (active && target && target !== id) {
        onLayoutChange(`Moved column: ${labelOf(id)}`, moveColumn(layout, id, target));
      }
    };
    source.addEventListener("pointermove", move);
    source.addEventListener("pointerup", end);
    source.addEventListener("pointercancel", end);
  };

  const shift = (id: TaskColumn, step: -1 | 1) => {
    const over = neighbor(columns, id, step);
    if (over) onLayoutChange(`Moved column: ${labelOf(id)}`, moveColumn(layout, id, over));
  };

  const head = (id: TaskColumn | "title", label: string) => {
    const sort = SORT_OF[id];
    const active = props.sortable && sort !== undefined && props.sort === sort;
    const property = id === "title" ? null : id;
    const Icon = COLUMN_ICON[id] ?? TagIcon;
    return (
      <div
        key={id}
        role="columnheader"
        data-col={id}
        aria-sort={active ? (sort === "priority" ? "descending" : "ascending") : undefined}
        className={cn(
          "group/head relative flex h-full min-w-0 items-center gap-1",
          property && "border-l border-border pl-2",
        )}
        onPointerDown={property ? (event) => startMove(property, event) : undefined}
        onClickCapture={(event) => {
          if (moved.current) event.stopPropagation();
        }}
      >
        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        {sort ? (
          <button
            type="button"
            className="-mx-1 inline-flex cursor-pointer items-center gap-1 rounded-sm px-1 font-medium text-muted-foreground text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onClick={() => props.onSort(sort)}
          >
            {label}
            {active ? (
              sort === "priority" ? (
                <ArrowDownIcon aria-hidden className="size-3" />
              ) : (
                <ArrowUpIcon aria-hidden className="size-3" />
              )
            ) : null}
          </button>
        ) : (
          <span
            className={cn(
              "truncate font-medium text-muted-foreground text-xs",
              property && draggable && "cursor-grab",
            )}
          >
            {label}
          </span>
        )}
        {id === "title" && props.hidden > 0 ? (
          <span className="text-2xs text-muted-foreground">
            +{props.hidden} hidden
            <span className="sr-only"> columns. Widen the table to see them.</span>
          </span>
        ) : null}
        {property ? (
          <Menu>
            <MenuTrigger
              render={
                <button
                  type="button"
                  aria-label={`${label} column options`}
                  className="ml-auto grid size-5 shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground opacity-0 outline-none hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring group-hover/head:opacity-100 data-[popup-open]:opacity-100 pointer-coarse:opacity-100"
                  onPointerDown={(event) => event.stopPropagation()}
                />
              }
            >
              <ChevronDownIcon aria-hidden className="size-3" />
            </MenuTrigger>
            <MenuPopup align="start" className="min-w-44">
              {isCustomColumn(property) && onEditProperty ? (
                <MenuItem onClick={() => onEditProperty(property, cellOf(property))}>
                  <PencilIcon aria-hidden />
                  Edit property
                </MenuItem>
              ) : null}
              <MenuItem onClick={() => fit(property)}>
                <MoveHorizontalIcon aria-hidden />
                Fit width to content
              </MenuItem>
              <MenuItem
                disabled={neighbor(columns, property, -1) === null}
                onClick={() => shift(property, -1)}
              >
                <ArrowLeftIcon aria-hidden />
                Move left
              </MenuItem>
              <MenuItem
                disabled={neighbor(columns, property, 1) === null}
                onClick={() => shift(property, 1)}
              >
                <ArrowRightIcon aria-hidden />
                Move right
              </MenuItem>
            </MenuPopup>
          </Menu>
        ) : null}
        {property && draggable ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={`Resize ${label}`}
            aria-valuenow={widthOf(layout, property)}
            aria-valuemin={COLUMN_MIN}
            aria-valuemax={COLUMN_MAX}
            tabIndex={0}
            onPointerDown={(event) => {
              event.stopPropagation();
              startResize(property, event);
            }}
            onDoubleClick={() => fit(property)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              commitWidth(
                property,
                widthOf(layout, property) + (event.key === "ArrowLeft" ? -KEY_STEP : KEY_STEP),
              );
            }}
            className="absolute top-0 -right-2 z-[3] h-full w-3 cursor-col-resize touch-none outline-none after:absolute after:inset-y-1.5 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full after:transition-colors after:duration-150 hover:after:bg-primary/70 focus-visible:after:bg-primary"
          />
        ) : null}
      </div>
    );
  };
  return (
    <div
      ref={rowRef}
      role="row"
      className="relative grid h-8 shrink-0 items-center gap-x-2 border-b bg-background pr-2"
      style={{ gridTemplateColumns: props.template }}
    >
      <div role="columnheader">
        <span className="sr-only">Select</span>
      </div>
      {head("title", "Title")}
      {columns.map((column) => head(column, labelOf(column)))}
      <div role="columnheader" className="flex justify-end">
        <span className="sr-only">Actions</span>
        {onEditProperty ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label="Add property"
                  data-add-property
                  onClick={(event) => onEditProperty(null, event.currentTarget)}
                />
              }
            >
              <PlusIcon aria-hidden />
            </TooltipTrigger>
            <TooltipPopup>Add property</TooltipPopup>
          </Tooltip>
        ) : null}
      </div>
      <div
        ref={guideRef}
        hidden
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 z-20 w-0.5 -translate-x-px rounded-full bg-primary"
      />
      <div
        ref={dropRef}
        hidden
        aria-hidden
        className="pointer-events-none absolute inset-y-1 left-0 z-[4] w-0.5 rounded-full bg-primary"
      />
    </div>
  );
}

/**
 * The Table view: sticky column headers, aligned fixed columns, inline edits, and a virtualized
 * list of rows. Under 680 px a row keeps every property on two lines; under 500 px it is a card.
 */
export function TaskDataGrid(props: {
  tasks: ReadonlyArray<TaskView>;
  sections: ReadonlyArray<TaskSectionGroup>;
  groupBy: TaskListGroupBy;
  /** Folded and opened groups. The page keeps them so "Collapse all" reaches every view. */
  overrides: GroupOverrides;
  onOverridesChange: Dispatch<SetStateAction<GroupOverrides>>;
  columns: ReadonlyArray<TaskColumn>;
  layout: ColumnLayout;
  onLayoutChange: LayoutChange;
  customLabels: ReadonlyMap<string, string>;
  onEditProperty: EditProperty | null;
  sort: TaskSort;
  onSort: (sort: TaskSort) => void;
  onMoveRow: RowMove;
  context: TaskContext;
  actions: TaskActions;
  selectedId: string | null;
  onSelect: (task: TaskView) => void;
  empty: TasksEmptyContext;
  checked: ReadonlySet<string>;
  onCheck: (id: string) => void;
  colorRules: ReadonlyArray<ColorRule>;
  /** Null when the user cannot add a task here. */
  onAdd: (() => void) | null;
}) {
  const { tasks, sections, groupBy, context, actions, selectedId } = props;
  const { ref: sizeRef, width } = useElementWidth<HTMLDivElement>();
  const layout = rowLayoutFor(width);
  // Grouped by status, the Status column repeats the group name, so it gives its room away.
  const wanted = orderColumns(
    groupBy === "status" ? props.columns.filter((column) => column !== "status") : props.columns,
    props.layout,
  );
  // Beside the peek the table keeps its grid and hides columns in a fixed order.
  const { shown: columns, hidden } =
    layout === "grid" ? fitColumns(width, wanted, props.layout) : { shown: wanted, hidden: 0 };
  const template = gridTemplate(columns, props.layout);
  const listRef = useRef<HTMLDivElement>(null);
  const virtualRef = useRef<LegendListRef | null>(null);
  const { overrides, onOverridesChange: setOverrides } = props;

  const groups = buildListGroups({
    tasks,
    sections,
    groupBy,
    team: context.team,
    now: context.now,
    manual: props.sort === "manual",
  });
  const { touch, lineRef, step, ...reorder } = useRowReorder({
    groups,
    onMove: props.onMoveRow,
    scroller: () => virtualRef.current?.getScrollableNode() ?? null,
  });
  const stepping = touch && props.sort === "manual";
  const projectNames = projectNameIndex(context.projects);
  const visibleIds = visibleTaskIds(groups, overrides);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const items = flattenGroups(groups, overrides);
  const stickyHeaderIndices = items.flatMap((item, index) =>
    item.kind === "header" ? [index] : [],
  );
  const tabbableId =
    selectedId !== null && visibleIds.includes(selectedId) ? selectedId : (visibleIds[0] ?? null);
  const selecting = props.checked.size > 0;

  const select = props.onSelect;
  const toggle = (key: string) => {
    const group = groups.find((candidate) => candidate.key === key);
    if (!group) return;
    setOverrides((current) => ({ ...current, [key]: !isGroupExpanded(group, current) }));
  };
  const runAction = (task: TaskView, action: RowAction) => {
    switch (action) {
      case "send":
        return actions.sendToAgent(task);
      case "claim":
        return actions.claim(task);
      case "release":
        return actions.release(task);
      default:
        return actions.setStatus(task, action);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (reorder.onKeyDown(event)) return;
    if (!NAV_KEYS.has(event.key) || !(event.target instanceof HTMLElement)) return;
    const currentId = event.target.closest("[data-row-id]")?.getAttribute("data-row-id");
    if (currentId === undefined || currentId === null) return;
    event.preventDefault();
    const nextId = nextTaskId(visibleIds, currentId, event.key as ListNavigationKey);
    const next = nextId === null ? undefined : tasksById.get(nextId);
    if (!next || nextId === currentId) return;
    select(next);
    const focusRow = () =>
      listRef.current
        ?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(nextId!)}"]`)
        ?.focus({ preventScroll: true });
    const index = items.findIndex((item) => item.kind === "task" && item.key === nextId);
    void Promise.resolve(
      index < 0
        ? undefined
        : virtualRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 }),
    ).then(() => requestAnimationFrame(focusRow));
  };

  if (groups.length === 0) {
    return (
      <div ref={sizeRef} className="h-full">
        <TasksEmpty icon={<TableIcon />} {...props.empty} />
      </div>
    );
  }

  // The first and last row of a group cannot move past it.
  const firsts = new Set(groups.map((group) => group.tasks[0]?.id));
  const lasts = new Set(groups.map((group) => group.tasks.at(-1)?.id));
  const renderItem = ({ item }: { item: ListItem }) =>
    item.kind === "header" ? (
      <GroupRow
        expanded={isGroupExpanded(item.group, overrides)}
        group={item.group}
        onToggle={toggle}
      />
    ) : (
      <DataRow
        task={item.task}
        layout={layout}
        columns={columns}
        template={template}
        busy={actions.isBusy(item.task.id)}
        canSend={actions.canSendToAgent(item.task)}
        mine={sameMember(item.task.claimedBy, context.member)}
        team={context.team}
        context={context}
        actions={actions}
        now={context.now}
        onAction={runAction}
        onSelect={select}
        onStep={stepping ? step : undefined}
        canUp={!firsts.has(item.task.id)}
        canDown={!lasts.has(item.task.id)}
        checked={props.checked.has(item.task.id)}
        selecting={selecting}
        onCheck={props.onCheck}
        projectName={projectNameFor(item.task, projectNames)}
        selected={selectedId === item.task.id}
        tabbable={tabbableId === item.task.id}
        colorRules={props.colorRules}
      />
    );

  return (
    <div ref={sizeRef} className="h-full min-h-0">
      <div
        className={cn("relative flex h-full min-h-0 flex-col", !touch && "select-none")}
        onKeyDown={onKeyDown}
        onPointerDown={reorder.onPointerDown}
        ref={listRef}
        role="table"
        aria-label="Tasks"
        aria-rowcount={items.length}
      >
        {layout === "grid" ? (
          <div role="rowgroup" className="shrink-0">
            <HeaderRow
              template={template}
              columns={columns}
              sort={props.sort}
              sortable={groupBy !== "state"}
              onSort={props.onSort}
              hidden={hidden}
              layout={props.layout}
              tableWidth={width}
              onLayoutChange={props.onLayoutChange}
              customLabels={props.customLabels}
              onEditProperty={props.onEditProperty}
            />
          </div>
        ) : null}
        <div role="rowgroup" className="min-h-0 flex-1">
          <LegendList<ListItem>
            // The layout is part of the key, so a resize across a breakpoint measures rows again.
            key={layout}
            ref={virtualRef}
            className="h-full overflow-y-auto"
            // Cards end clear of the round Help button in the bottom right corner.
            contentContainerStyle={{ paddingBottom: layout === "grid" ? 0 : 64 }}
            data={items}
            drawDistance={600}
            ListFooterComponent={
              props.onAdd ? (
                <button
                  type="button"
                  onClick={props.onAdd}
                  className="flex h-9 w-full cursor-pointer items-center gap-2 border-b border-border pl-10 text-left text-muted-foreground text-sm outline-none hover:bg-accent/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11"
                >
                  <PlusIcon aria-hidden className="size-3.5" />
                  New task
                </button>
              ) : null
            }
            estimatedItemSize={ROW_HEIGHT[layout]}
            extraData={renderItem}
            getItemType={(item) => (item.kind === "header" ? "header" : layout)}
            keyExtractor={(item) => item.key}
            renderItem={renderItem}
            stickyHeaderIndices={stickyHeaderIndices}
          />
        </div>
        <RowDropLine ref={lineRef} />
      </div>
    </div>
  );
}
