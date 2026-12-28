import type { TaskBoardTaskStatus } from "@t3tools/contracts";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  KanbanIcon,
  PlusIcon,
} from "lucide-react";
import {
  useRef,
  useState,
  type Dispatch,
  type DragEvent,
  type ReactNode,
  type SetStateAction,
} from "react";

import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { subagentsCatalogQuery } from "~/state/subagents";
import { rowTint, type ColorRule } from "./colorRules.logic";
import { BoardCard, type CardHandlers } from "./BoardCard";
import { useDutyRuns } from "./dutyRuns";
import { assignableAgents, ownerOf } from "./owner.logic";
import { StatusBadge } from "./TaskBadges";
import {
  groupByStatus,
  statusLabel,
  type TaskSectionGroup,
  type TaskView,
} from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import { isCustomColumn, type TaskColumn } from "./taskColumns.logic";
import type { TaskDraft } from "./taskDraft.logic";
import { TasksEmpty, type TasksEmptyContext } from "./TaskEmptyStates";
import { propertyText, shownProperty } from "./taskProperties.logic";
import {
  boardDropIndex,
  buildListGroups,
  CELL_PAGE,
  isGroupExpanded,
  pageColumn,
  projectNameFor,
  projectNameIndex,
  statusChangeForDrop,
  type GroupOverrides,
} from "./taskRows";
import type { BoardGroupBy } from "./tasksPage.logic";
import type { RowMove } from "./useRowReorder";

/** One status of the Board, or of one of its rows. A card can only be dropped inside its own row. */
type Cell = {
  readonly key: string;
  readonly row: string;
  readonly status: TaskBoardTaskStatus;
  readonly tasks: ReadonlyArray<TaskView>;
  readonly visible: ReadonlyArray<TaskView>;
  readonly hidden: number;
  readonly page: number;
  /** What a task added here starts with. */
  readonly preset: Partial<TaskDraft>;
};
type DropAt = { readonly id: string; readonly edge: "before" | "after" };

/** The shown card next to the pointer, read by height so the gaps between cards count too. */
function cardAt(cell: Element, y: number): DropAt | null {
  let last: string | null = null;
  for (const card of cell.querySelectorAll<HTMLElement>("[data-task-id]")) {
    const rect = card.getBoundingClientRect();
    const id = card.dataset.taskId ?? "";
    if (y < rect.top + rect.height / 2) return { id, edge: "before" };
    last = id;
  }
  return last === null ? null : { id: last, edge: "after" };
}

export function TaskKanbanView(props: {
  tasks: ReadonlyArray<TaskView>;
  sections: ReadonlyArray<TaskSectionGroup>;
  groupBy: BoardGroupBy;
  overrides: GroupOverrides;
  onOverridesChange: Dispatch<SetStateAction<GroupOverrides>>;
  folded: ReadonlyArray<TaskBoardTaskStatus>;
  onFoldedChange: (folded: TaskBoardTaskStatus[]) => void;
  /** The shown properties. Status is the column, so a card never repeats it. */
  columns: ReadonlyArray<TaskColumn>;
  colorRules: ReadonlyArray<ColorRule>;
  /** True under the Manual sort, where a drop also sets the place. */
  manual: boolean;
  onMoveRow: RowMove;
  /** Null when this Board cannot take new tasks. */
  onAdd: ((preset: Partial<TaskDraft>) => void) | null;
  context: TaskContext;
  actions: TaskActions;
  selectedId: string | null;
  onSelect: (task: TaskView) => void;
  empty: TasksEmptyContext;
}) {
  const { tasks, sections, groupBy, columns, manual, context, actions, folded, onAdd } = props;
  const { byProject } = context.properties;
  const rootRef = useRef<HTMLDivElement>(null);
  const dragged = useRef<{ readonly task: TaskView; readonly row: string } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [over, setOver] = useState<{ readonly key: string; readonly at: DropAt | null } | null>(
    null,
  );
  // Extra cards per cell the user asked for with "Show more".
  const [extra, setExtra] = useState<Readonly<Record<string, number>>>({});

  const grouped = groupBy !== "none";
  const rows = buildListGroups({
    tasks,
    sections,
    groupBy,
    team: context.team,
    now: context.now,
    manual,
  }).map((group) => {
    const [, value = ""] = group.key.split(/:(.*)/s);
    const preset: Partial<TaskDraft> =
      groupBy === "project" && value !== "general"
        ? { projectSlug: value }
        : groupBy === "priority"
          ? { priority: value as TaskDraft["priority"] }
          : {};
    const cells = groupByStatus(group.tasks).map(({ status, tasks: all }): Cell => {
      const key = `${group.key}|${status}`;
      const size = grouped ? CELL_PAGE : undefined;
      return {
        key,
        row: group.key,
        status,
        tasks: all,
        ...pageColumn(status, all, extra[key] ?? 0, size),
        preset: { ...preset, status },
      };
    });
    return { group, cells };
  });
  const environmentId = usePrimaryEnvironmentId();
  const { scope, scopeReady } = useActiveAiosWorkspace();
  const catalog = useEnvironmentQuery(
    environmentId && scopeReady ? subagentsCatalogQuery({ environmentId, input: scope }) : null,
  );
  const agents = assignableAgents(context.team, catalog.data?.entries ?? []);
  const projectNames = projectNameIndex(context.projects);
  const runs = useDutyRuns();

  const clearDrag = useStableCallback(() => {
    dragged.current = null;
    setDraggingId(null);
    setOver(null);
  });
  const cellOf = (id: string) =>
    rows.flatMap((row) => row.cells).find((cell) => cell.tasks.some((task) => task.id === id));
  const onSelect = useStableCallback((task: TaskView) => props.onSelect(task));
  const onMove = useStableCallback((task: TaskView, status: TaskBoardTaskStatus) =>
    actions.setStatus(task, status),
  );
  const onSend = useStableCallback((task: TaskView) => actions.sendToAgent(task));
  const onAssign = useStableCallback((task: TaskView, agent: string) =>
    actions.setAssignee(task, agent),
  );
  const onStep = useStableCallback((task: TaskView, direction: -1 | 1) => {
    const ids = cellOf(task.id)?.tasks.map((item) => item.id);
    if (!ids || task.status === "done") return;
    const index = ids.indexOf(task.id) + direction;
    if (index < 0 || index >= ids.length) return;
    props.onMoveRow(ids, task.id, index);
    // The card renders in its new place first, then it gets the focus back.
    requestAnimationFrame(() =>
      rootRef.current
        ?.querySelector<HTMLElement>(`[data-task-id="${CSS.escape(task.id)}"] [data-card-title]`)
        ?.focus(),
    );
  });
  const onDragStart = useStableCallback((event: DragEvent<HTMLElement>, task: TaskView) => {
    dragged.current = { task, row: cellOf(task.id)?.row ?? "" };
    event.dataTransfer.effectAllowed = "move";
    // Firefox only starts a drag when some data is set.
    event.dataTransfer.setData("text/plain", task.id);
    setDraggingId(task.id);
  });
  const handlers: CardHandlers = {
    onSelect,
    onMove,
    onStep,
    onSend,
    onAssign,
    onDragStart,
    onDragEnd: clearDrag,
  };

  const indexFor = (cell: Cell, task: TaskView, at: DropAt | null) =>
    boardDropIndex({
      task,
      target: cell.status,
      orderedIds: cell.tasks.map((item) => item.id),
      over: at,
      manual,
    });
  const dropProps = (cell: Cell) => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      const drag = dragged.current;
      if (!drag || drag.row !== cell.row) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const near = cardAt(event.currentTarget, event.clientY);
      // The line shows only where the card will really land.
      const at = indexFor(cell, drag.task, near) === null ? null : near;
      setOver((current) =>
        current?.key === cell.key && current.at?.id === at?.id && current.at?.edge === at?.edge
          ? current
          : { key: cell.key, at },
      );
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (
        event.relatedTarget instanceof Node &&
        event.currentTarget.contains(event.relatedTarget)
      ) {
        return;
      }
      setOver((current) => (current?.key === cell.key ? null : current));
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const drag = dragged.current;
      if (!drag || drag.row !== cell.row) return;
      event.preventDefault();
      const index = indexFor(cell, drag.task, cardAt(event.currentTarget, event.clientY));
      clearDrag();
      if (index !== null) {
        props.onMoveRow(
          cell.tasks.map((item) => item.id),
          drag.task.id,
          index,
        );
      }
      const next = statusChangeForDrop(drag.task, cell.status);
      if (next) actions.setStatus(drag.task, next);
    },
  });

  if (tasks.length === 0) {
    return <TasksEmpty icon={<KanbanIcon />} {...props.empty} />;
  }

  const custom = columns.filter(isCustomColumn);
  const detailOf = (task: TaskView) =>
    [
      // The row already names the project.
      columns.includes("project") && groupBy !== "project"
        ? projectNameFor(task, projectNames)
        : null,
      ...custom.map((key) => {
        const shown = shownProperty(byProject, task, key);
        return shown ? propertyText(shown.property, task.props?.[key], context.team) : null;
      }),
    ]
      .filter(Boolean)
      .join(" · ");
  const cards = (cell: Cell) => (
    <>
      {cell.visible.map((task) => (
        <BoardCard
          key={task.id}
          agents={agents}
          busy={actions.isBusy(task.id)}
          canSend={
            (task.status === "todo" || task.status === "in_progress") &&
            actions.canSendToAgent(task)
          }
          detail={detailOf(task)}
          tint={rowTint(props.colorRules, task, projectNameFor(task, projectNames), context.team)}
          dragging={draggingId === task.id}
          dropEdge={over?.key === cell.key && over.at?.id === task.id ? over.at.edge : null}
          now={context.now}
          owner={columns.includes("owner") ? ownerOf(task, context.team) : null}
          run={runs.get(task.id)}
          selected={props.selectedId === task.id}
          showDue={columns.includes("due")}
          showGates={columns.includes("gates")}
          showPriority={columns.includes("priority")}
          task={task}
          {...handlers}
        />
      ))}
      {cell.hidden > 0 ? (
        <Button
          className="shrink-0"
          onClick={() =>
            setExtra((current) => ({
              ...current,
              [cell.key]: (current[cell.key] ?? 0) + cell.page,
            }))
          }
          size="sm"
          variant="ghost-muted"
        >
          Show {Math.min(cell.page, cell.hidden)} more
        </Button>
      ) : null}
    </>
  );
  // A new task cannot start as Done.
  const canAdd = (cell: Cell) => onAdd !== null && cell.status !== "done";
  const add = (cell: Cell) =>
    canAdd(cell) ? (
      <Button
        className="w-full justify-start pointer-coarse:h-11"
        onClick={() => onAdd?.(cell.preset)}
        size="sm"
        variant="ghost-muted"
      >
        <PlusIcon aria-hidden />
        Add task
      </Button>
    ) : null;
  const header = (status: TaskBoardTaskStatus, count: number, control: ReactNode) => (
    <header className="flex h-11 shrink-0 items-center gap-2 ps-2 pe-1.5">
      <h3 className="flex min-w-0">
        <StatusBadge status={status} />
      </h3>
      <span className="flex-1 text-muted-foreground text-xs tabular-nums">{count}</span>
      {control}
    </header>
  );
  const cellClass = (cell: Cell) =>
    cn(
      "rounded-xl bg-sidebar",
      over?.key === cell.key && "bg-state/10 ring-1 ring-state/50 ring-inset",
    );

  if (grouped) {
    const totals = groupByStatus(tasks);
    return (
      <div
        ref={rootRef}
        className="@container/board h-full min-h-0 overflow-auto [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:size-1.5"
      >
        <div className="min-w-[74.5rem] @max-md/board:min-w-[calc(410cqw+4.5rem)]">
          <div className="sticky top-0 z-10 grid grid-cols-5 gap-3 bg-background px-3">
            {totals.map(({ status, tasks: all }) => (
              <div key={status}>{header(status, all.length, null)}</div>
            ))}
          </div>
          {rows.map(({ group, cells }) => {
            const open = isGroupExpanded(group, props.overrides);
            return (
              <section key={group.key} aria-label={group.label ?? undefined}>
                <h3 className="border-t">
                  <button
                    aria-expanded={open}
                    className="sticky left-0 flex h-9 items-center gap-2 px-3 font-medium text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:h-11"
                    onClick={() =>
                      props.onOverridesChange((current) => ({ ...current, [group.key]: !open }))
                    }
                    type="button"
                  >
                    <ChevronRightIcon
                      aria-hidden
                      className={cn("size-3.5 text-muted-foreground", open && "rotate-90")}
                    />
                    {group.label}
                    <span className="font-normal text-muted-foreground text-xs tabular-nums">
                      {group.count}
                    </span>
                  </button>
                </h3>
                {open ? (
                  <div className="grid grid-cols-5 gap-3 px-3 pb-3">
                    {cells.map((cell) => (
                      <section
                        key={cell.key}
                        aria-label={statusLabel(cell.status)}
                        className={cn(
                          "group/cell flex min-h-14 min-w-0 flex-col gap-2 p-2",
                          cellClass(cell),
                        )}
                        {...dropProps(cell)}
                      >
                        {cards(cell)}
                        <div className="opacity-0 focus-within:opacity-100 group-hover/cell:opacity-100 pointer-coarse:opacity-100">
                          {add(cell)}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className="@container/board flex h-full min-h-0 snap-x snap-proximity scroll-px-3 gap-3 overflow-x-auto overscroll-x-contain p-3 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:size-1.5"
    >
      {rows[0]?.cells.map((cell) => {
        const label = statusLabel(cell.status);
        if (folded.includes(cell.status)) {
          return (
            <section
              key={cell.key}
              aria-label={label}
              className={cn("w-12 shrink-0 snap-start", cellClass(cell))}
              {...dropProps(cell)}
            >
              <button
                aria-label={`Open the ${label} column, ${cell.tasks.length} tasks`}
                className="flex size-full flex-col items-center gap-2.5 rounded-xl py-3 text-muted-foreground text-xs outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() =>
                  props.onFoldedChange(folded.filter((status) => status !== cell.status))
                }
                type="button"
              >
                <ChevronLeftIcon aria-hidden className="size-3.5" />
                <span className="tabular-nums">{cell.tasks.length}</span>
                <span className="font-medium text-foreground [writing-mode:vertical-rl]">
                  {label}
                </span>
              </button>
            </section>
          );
        }
        return (
          <section
            key={cell.key}
            aria-label={label}
            className={cn(
              "flex min-w-0 shrink-0 grow basis-68 snap-start flex-col @max-md/board:basis-[82cqw]",
              cellClass(cell),
            )}
            {...dropProps(cell)}
          >
            {header(
              cell.status,
              cell.tasks.length,
              <Menu>
                <MenuTrigger
                  render={
                    <Button aria-label={`${label} column`} size="icon-xs" variant="ghost-muted" />
                  }
                >
                  <EllipsisIcon />
                </MenuTrigger>
                <MenuPopup align="end">
                  {canAdd(cell) ? (
                    <MenuItem onClick={() => onAdd?.(cell.preset)}>Add task</MenuItem>
                  ) : null}
                  <MenuItem onClick={() => props.onFoldedChange([...folded, cell.status])}>
                    Fold column
                  </MenuItem>
                </MenuPopup>
              </Menu>,
            )}
            <div className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain px-2 py-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:size-1.5">
              {cards(cell)}
            </div>
            <div className="shrink-0 px-2 pb-1.5">{add(cell)}</div>
          </section>
        );
      })}
    </div>
  );
}
