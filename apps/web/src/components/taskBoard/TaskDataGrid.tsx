import { LegendList, type LegendListRef } from "@legendapp/list/react";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, TableIcon } from "lucide-react";
import { useRef, type Dispatch, type KeyboardEvent, type SetStateAction } from "react";

import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";
import { DataRow, type RowAction } from "./TaskDataRow";
import { useElementWidth } from "./useElementWidth";
import { TasksEmpty, type TasksEmptyContext } from "./TaskEmptyStates";
import { type TaskSectionGroup, type TaskSort, type TaskView } from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import type { TaskListGroupBy } from "./tasksPage.logic";
import {
  fitColumns,
  gridTemplate,
  rowLayoutFor,
  TASK_COLUMNS,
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
const ROW_HEIGHT: Record<RowLayout, number> = { grid: 40, stacked: 62, card: 116 };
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

/** The column header row. It stays above the scrolling rows, so it is always in view. */
function HeaderRow(props: {
  readonly template: string;
  readonly columns: ReadonlyArray<TaskColumn>;
  readonly sort: TaskSort;
  readonly sortable: boolean;
  readonly onSort: (sort: TaskSort) => void;
  /** How many columns the width pushed out; the title header says so. */
  readonly hidden: number;
}) {
  const head = (id: TaskColumn | "title", label: string) => {
    const sort = SORT_OF[id];
    const active = props.sortable && sort !== undefined && props.sort === sort;
    return (
      <div
        key={id}
        role="columnheader"
        aria-sort={active ? (sort === "priority" ? "descending" : "ascending") : undefined}
        className="flex min-w-0 items-center gap-2"
      >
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
          <span className="font-medium text-muted-foreground text-xs">{label}</span>
        )}
        {id === "title" && props.hidden > 0 ? (
          <span className="text-2xs text-muted-foreground">
            +{props.hidden} hidden
            <span className="sr-only"> columns. Widen the table to see them.</span>
          </span>
        ) : null}
      </div>
    );
  };
  return (
    <div
      role="row"
      className="grid h-8 shrink-0 items-center gap-x-2 border-b bg-background pr-2"
      style={{ gridTemplateColumns: props.template }}
    >
      <div role="columnheader">
        <span className="sr-only">Select</span>
      </div>
      {head("title", "Title")}
      {props.columns.map((column) =>
        head(column, TASK_COLUMNS.find((entry) => entry.id === column)?.label ?? column),
      )}
      <div role="columnheader">
        <span className="sr-only">Actions</span>
      </div>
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
  sort: TaskSort;
  onSort: (sort: TaskSort) => void;
  context: TaskContext;
  actions: TaskActions;
  selectedId: string | null;
  onSelect: (task: TaskView) => void;
  empty: TasksEmptyContext;
  checked: ReadonlySet<string>;
  onCheck: (id: string) => void;
}) {
  const { tasks, sections, groupBy, context, actions, selectedId } = props;
  const { ref: sizeRef, width } = useElementWidth<HTMLDivElement>();
  const layout = rowLayoutFor(width);
  // Grouped by status, the Status column repeats the group name, so it gives its room away.
  const wanted =
    groupBy === "status" ? props.columns.filter((column) => column !== "status") : props.columns;
  // Beside the peek the table keeps its grid and hides columns in a fixed order.
  const { shown: columns, hidden } =
    layout === "grid" ? fitColumns(width, wanted) : { shown: wanted, hidden: 0 };
  const template = gridTemplate(columns);
  const listRef = useRef<HTMLDivElement>(null);
  const virtualRef = useRef<LegendListRef | null>(null);
  const { overrides, onOverridesChange: setOverrides } = props;

  const groups = buildListGroups({
    tasks,
    sections,
    groupBy,
    team: context.team,
    now: context.now,
  });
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
        checked={props.checked.has(item.task.id)}
        selecting={selecting}
        onCheck={props.onCheck}
        projectName={projectNameFor(item.task, projectNames)}
        selected={selectedId === item.task.id}
        tabbable={tabbableId === item.task.id}
      />
    );

  return (
    <div ref={sizeRef} className="h-full min-h-0">
      <div
        className="flex h-full min-h-0 flex-col"
        onKeyDown={onKeyDown}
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
            estimatedItemSize={ROW_HEIGHT[layout]}
            extraData={renderItem}
            getItemType={(item) => (item.kind === "header" ? "header" : layout)}
            keyExtractor={(item) => item.key}
            renderItem={renderItem}
            stickyHeaderIndices={stickyHeaderIndices}
          />
        </div>
      </div>
    </div>
  );
}
