import type { TaskBoardTaskStatus, TaskBoardTeamMember } from "@t3tools/contracts";
import { BotIcon, ClockAlertIcon, EllipsisIcon, UsersIcon } from "lucide-react";
import { memo, useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { cn } from "~/lib/utils";
import { TruncatedText } from "../windows/shared/TruncatedText";
import { ROW_TINT, taskColors, type ColorRule } from "./colorRules.logic";
import { LiveStepChip } from "./LiveStepChip";
import { ChecklistBar, PriorityBadge, StatusBadge } from "./TaskBadges";
import {
  DueEditCell,
  DueFace,
  OwnerEditCell,
  PriorityCell,
  ProjectCell,
  ProjectFace,
  StatusCell,
  TitleEdit,
} from "./TaskCells";
import { PropertyCell, PropertyFace } from "./PropertyCell";
import { shownProperty, valueList } from "./taskProperties.logic";
import { PresenceChips } from "./TaskPresence";
import { RowMoveButtons } from "./TaskRowMove";
import { OwnerCell } from "./TaskRowParts";
import { hasActiveAgent } from "./owner.logic";
import { isOpen, statusLabel, taskFlags, type TaskView } from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import {
  isCustomColumn,
  type CustomColumn,
  type RowLayout,
  type TaskColumn,
} from "./taskColumns.logic";

export type RowAction = "send" | "claim" | "release" | TaskBoardTaskStatus;
const MOVE_TO: ReadonlyArray<TaskBoardTaskStatus> = ["todo", "in_progress", "review", "blocked"];

export type RowProps = {
  readonly task: TaskView;
  readonly layout: RowLayout;
  readonly columns: ReadonlyArray<TaskColumn>;
  readonly template: string;
  readonly selected: boolean;
  readonly tabbable: boolean;
  readonly busy: boolean;
  readonly now: number;
  readonly projectName: string | null;
  readonly context: TaskContext;
  readonly actions: TaskActions;
  readonly canSend: boolean;
  readonly mine: boolean;
  readonly team: ReadonlyArray<TaskBoardTeamMember>;
  readonly onSelect: (task: TaskView) => void;
  readonly onAction: (task: TaskView, action: RowAction) => void;
  readonly checked: boolean;
  readonly selecting: boolean;
  readonly onCheck: ((id: string) => void) | undefined;
  /** Set on a phone under the Manual sort: the row shows move buttons. */
  readonly onStep?: ((id: string, direction: -1 | 1) => void) | undefined;
  readonly colorRules: ReadonlyArray<ColorRule>;
  readonly canUp?: boolean;
  readonly canDown?: boolean;
};

function RowMenu(props: {
  readonly task: TaskView;
  readonly live: boolean;
  readonly busy: boolean;
  readonly canSend: boolean;
  readonly mine: boolean;
  readonly onAction: RowProps["onAction"];
  readonly onRename: () => void;
}) {
  const { task } = props;
  const open = isOpen(task);
  const done = task.status === "done";
  const label = `Actions for ${task.title}`;
  const trigger = (
    <Button
      aria-label={label}
      data-row-menu
      disabled={props.busy}
      size="icon-xs"
      variant="ghost-muted"
    />
  );
  return (
    <div
      role="cell"
      className="flex justify-end opacity-0 focus-within:opacity-100 group-hover/row:opacity-100 has-[[data-popup-open]]:opacity-100 pointer-coarse:opacity-100 max-sm:opacity-100"
    >
      {props.live ? (
        <Menu>
          <MenuTrigger render={trigger}>
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={props.onRename}>Rename</MenuItem>
            {props.canSend ? (
              <MenuItem onClick={() => props.onAction(task, "send")}>
                <BotIcon />
                Draft AI chat
              </MenuItem>
            ) : null}
            {open && !task.claimedBy ? (
              <MenuItem onClick={() => props.onAction(task, "claim")}>Take</MenuItem>
            ) : null}
            {open && props.mine ? (
              <MenuItem onClick={() => props.onAction(task, "release")}>Give back</MenuItem>
            ) : null}
            {open ? (
              <>
                <MenuSeparator />
                <MenuGroup>
                  <MenuGroupLabel>Move to</MenuGroupLabel>
                  {MOVE_TO.filter((status) => status !== task.status).map((status) => (
                    <MenuItem key={status} onClick={() => props.onAction(task, status)}>
                      {statusLabel(status)}
                    </MenuItem>
                  ))}
                </MenuGroup>
              </>
            ) : null}
            <MenuSeparator />
            {done ? (
              <MenuItem onClick={() => props.onAction(task, "todo")}>Reopen</MenuItem>
            ) : (
              <MenuItem onClick={() => props.onAction(task, "done")}>Complete</MenuItem>
            )}
          </MenuPopup>
        </Menu>
      ) : (
        <Button
          {...{ "aria-label": label, "data-row-menu": true }}
          size="icon-xs"
          variant="ghost-muted"
        >
          <EllipsisIcon />
        </Button>
      )}
    </div>
  );
}

/**
 * One Table row, in the layout the table's width allows. Until a pointer or focus reaches it the
 * row draws plain labels; then it swaps in the editable cells, so a long list stays light.
 */
export const DataRow = memo(function DataRow(props: RowProps) {
  const { task, layout, columns, selected, busy, now, actions, context } = props;
  const done = task.status === "done";
  const [live, setLive] = useState(false);
  const [editing, setEditing] = useState(false);
  const refocusMenu = useRef(false);
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!live || !refocusMenu.current) return;
    refocusMenu.current = false;
    rowRef.current?.querySelector<HTMLElement>("[data-row-menu]")?.focus();
  }, [live]);
  const wake = live
    ? undefined
    : (event: FocusEvent) => {
        refocusMenu.current =
          event.target instanceof HTMLElement && event.target.hasAttribute("data-row-menu");
        setLive(true);
      };
  const flags = taskFlags(task, now);
  const has = (column: TaskColumn) => columns.includes(column);
  const titleClass = cn("min-w-0 text-sm", done && "text-muted-foreground line-through");

  const title = editing ? (
    <TitleEdit
      title={task.title}
      editing
      onCancel={() => setEditing(false)}
      onCommit={(next) => {
        setEditing(false);
        actions.setTitle(task, next);
      }}
    />
  ) : (
    <button
      aria-current={selected ? "true" : undefined}
      className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      data-row-id={task.id}
      onClick={() => props.onSelect(task)}
      onDoubleClick={() => actions.canEdit && setEditing(true)}
      onKeyDown={(event) => {
        if (event.key === "F2" && actions.canEdit) {
          event.preventDefault();
          setEditing(true);
        }
      }}
      tabIndex={props.tabbable ? 0 : -1}
      type="button"
    >
      {live ? (
        <TruncatedText text={task.title} className={titleClass} />
      ) : (
        <span className={cn("block truncate", titleClass)}>{task.title}</span>
      )}
      {flags.stale ? (
        <>
          <ClockAlertIcon aria-hidden className="size-3.5 shrink-0 text-warning-foreground" />
          <span className="sr-only">Stale</span>
        </>
      ) : null}
      {task.shared ? (
        <>
          <UsersIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="sr-only">Shared</span>
        </>
      ) : null}
      {hasActiveAgent(task) ? <LiveStepChip task={task} /> : null}
      <PresenceChips taskId={task.id} />
    </button>
  );

  const check =
    props.onCheck && layout !== "card" ? (
      <div
        role="cell"
        className={cn(
          "flex justify-center",
          !props.selecting &&
            "opacity-0 focus-within:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100",
        )}
      >
        <Checkbox
          aria-label={`Select ${task.title}`}
          data-row-check
          checked={props.checked}
          onCheckedChange={() => props.onCheck?.(task.id)}
        />
      </div>
    ) : (
      <div role="cell" />
    );

  const status = live ? (
    <StatusCell task={task} actions={actions} busy={busy} />
  ) : (
    <StatusBadge status={task.status} />
  );
  const priority = live ? (
    <PriorityCell task={task} actions={actions} busy={busy} />
  ) : (
    <PriorityBadge priority={task.priority} />
  );
  const project = live ? (
    <ProjectCell
      task={task}
      name={props.projectName}
      context={context}
      actions={actions}
      busy={busy}
    />
  ) : (
    <ProjectFace name={props.projectName} />
  );
  const owner = live ? (
    <OwnerEditCell task={task} context={context} actions={actions} busy={busy} />
  ) : (
    <OwnerCell task={task} team={props.team} tooltip={false} hideEmpty />
  );
  const due = live ? (
    <DueEditCell task={task} now={now} actions={actions} busy={busy} />
  ) : (
    <DueFace task={task} now={now} />
  );
  const gates = task.checklist?.total ? <ChecklistBar checklist={task.checklist} /> : <span />;
  const menu = (
    <RowMenu
      task={task}
      live={live}
      busy={busy}
      canSend={props.canSend}
      mine={props.mine}
      onAction={props.onAction}
      onRename={() => setEditing(true)}
    />
  );

  const custom = (key: CustomColumn) => {
    const shown = shownProperty(context.properties.byProject, task, key);
    if (!shown) return null;
    const face = { property: shown.property, value: task.props?.[key], team: props.team };
    return live && shown.defined ? (
      <PropertyCell
        {...face}
        member={context.member}
        disabled={busy || !actions.canEdit}
        onChange={(value) => actions.setProperty(task, key, value)}
      />
    ) : (
      <PropertyFace {...face} />
    );
  };
  // The narrow layouts list only the values a task has, each with its name.
  const customValues = columns.filter(isCustomColumn).flatMap((key) => {
    const value = task.props?.[key];
    const shown = shownProperty(context.properties.byProject, task, key);
    if (!shown || valueList(value).length === 0) return [];
    return [
      <span key={key} className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-xs">
        <span className="shrink-0 text-muted-foreground">{shown.property.label}</span>
        <PropertyFace property={shown.property} value={value} team={props.team} />
      </span>,
    ];
  });

  const move = props.onStep ? (
    <RowMoveButtons
      id={task.id}
      title={task.title}
      up={props.canUp ?? false}
      down={props.canDown ?? false}
      onStep={props.onStep}
    />
  ) : null;

  const colors = taskColors(props.colorRules, task, props.projectName, props.team);
  const shared = cn(
    "group/row relative border-b",
    colors.row && ROW_TINT[colors.row],
    "hover:bg-accent/40",
    selected && "bg-sidebar-row-active ring-1 ring-inset ring-border hover:bg-sidebar-row-active",
    busy && "opacity-60",
  );

  if (layout === "card") {
    return (
      <div
        ref={rowRef}
        role="row"
        aria-busy={busy}
        data-drag-row={task.id}
        onFocus={wake}
        className="px-3 py-1.5"
      >
        <div
          className={cn(
            "relative flex flex-col gap-2 rounded-lg border bg-card p-3",
            colors.row && ROW_TINT[colors.row],
            selected && "bg-sidebar-row-active ring-1 ring-inset ring-ring",
          )}
        >
          <div role="cell" className="flex min-w-0 items-start gap-2">
            <button
              aria-current={selected ? "true" : undefined}
              className={cn(
                "min-h-11 min-w-0 flex-1 cursor-pointer text-left font-medium text-sm leading-snug outline-none",
                "line-clamp-2 after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
                done && "text-muted-foreground line-through",
              )}
              data-row-id={task.id}
              onClick={() => props.onSelect(task)}
              tabIndex={props.tabbable ? 0 : -1}
              type="button"
            >
              {task.title}
            </button>
          </div>
          <div role="cell" className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
            {task.due ? <DueFace task={task} now={now} /> : null}
          </div>
          {customValues.length > 0 ? (
            <div role="cell" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {customValues}
            </div>
          ) : null}
          <div role="cell" className="flex min-w-0 items-center justify-between gap-3 text-xs">
            <ProjectFace name={props.projectName} />
            {hasActiveAgent(task) ? <LiveStepChip task={task} /> : null}
            <OwnerCell task={task} team={props.team} tooltip={false} hideEmpty />
            {gates}
            {move}
          </div>
        </div>
      </div>
    );
  }

  if (layout === "stacked") {
    return (
      <div
        ref={rowRef}
        role="row"
        aria-busy={busy}
        data-drag-row={task.id}
        onFocus={wake}
        onPointerEnter={live ? undefined : () => flushSync(() => setLive(true))}
        className={cn(
          shared,
          "grid h-[62px] grid-cols-[2.5rem_minmax(0,1fr)_auto_2.5rem] grid-rows-[1fr_1fr] items-center gap-x-2 pr-2",
        )}
      >
        <div className="row-span-2 flex justify-center">{check}</div>
        <div role="cell" className="flex min-w-0 items-center">
          {title}
          {move}
        </div>
        <div role="cell" className="min-w-max whitespace-nowrap">
          {has("due") ? due : null}
        </div>
        <div className="row-span-2">{menu}</div>
        <div role="cell" className="col-span-2 col-start-2 flex min-w-0 items-center gap-3">
          {has("status") ? status : null}
          {has("priority") ? priority : null}
          {has("project") ? (
            <span className="w-max min-w-0 max-w-40 shrink-0 overflow-hidden">{project}</span>
          ) : null}
          {has("owner") && task.claimedBy ? (
            <span className="min-w-0 max-w-28 overflow-hidden">{owner}</span>
          ) : null}
          {customValues.length > 0 ? (
            <span className="flex min-w-0 items-center gap-3 overflow-hidden">{customValues}</span>
          ) : null}
          {/* The gates bar sits at the right end of line two; "No gates" adds nothing here. */}
          {has("gates") && task.checklist?.total ? (
            <span className="ml-auto shrink-0 whitespace-nowrap">{gates}</span>
          ) : null}
        </div>
      </div>
    );
  }

  const cells: Record<Exclude<TaskColumn, CustomColumn>, ReactNode> = {
    status,
    priority,
    project,
    owner,
    due,
    gates,
  };
  return (
    <div
      ref={rowRef}
      role="row"
      aria-busy={busy}
      data-drag-row={task.id}
      onFocus={wake}
      // Swap in the live cells before the press starts: a press on a node that a later render
      // removes fires no click.
      onPointerEnter={live ? undefined : () => flushSync(() => setLive(true))}
      className={cn(shared, "grid h-9 items-center gap-x-2 pr-2")}
      style={{ gridTemplateColumns: props.template }}
    >
      {check}
      <div role="cell" className="flex min-w-0 items-center">
        {title}
        {move}
      </div>
      {columns.map((column) => (
        <div
          key={column}
          role="cell"
          className={cn(
            "flex h-full min-w-0 items-center overflow-hidden border-l border-border pl-2",
            colors.properties[column] && ROW_TINT[colors.properties[column]],
          )}
        >
          {isCustomColumn(column) ? custom(column) : cells[column]}
        </div>
      ))}
      {menu}
    </div>
  );
});
