import type { TaskBoardTaskPriority, TaskBoardTaskStatus } from "@t3tools/contracts";
import { CalendarClockIcon, ChevronDownIcon, FolderIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Menu,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { cn } from "~/lib/utils";
import { PriorityBadge, StatusBadge } from "./TaskBadges";
import { OwnerCell } from "./TaskRowParts";
import { formatDue, priorityLabel, statusLabel, type TaskView } from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import { ownerOf, ownerPickerItems, ownerPickerValue } from "./owner.logic";

const STATUSES: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
  "parked",
];
const PRIORITIES: ReadonlyArray<TaskBoardTaskPriority> = ["critical", "high", "medium", "low"];
const NO_PROJECT = "__no-project__";
const ANYONE = "__anyone__";

/** A cell's trigger: the value as it reads, a quiet chevron on hover, a visible focus ring. */
export const CELL_TRIGGER_CLASS =
  "group/cell -mx-1 inline-flex max-w-full min-w-0 [&>[data-slot=badge]]:shrink cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default disabled:opacity-64 disabled:hover:bg-transparent";

export function CellChevron() {
  return (
    <ChevronDownIcon
      aria-hidden
      className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 pointer-coarse:opacity-100"
    />
  );
}

function EditableMenu(props: {
  readonly label: string;
  readonly disabled: boolean;
  readonly trigger: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={props.label}
            disabled={props.disabled}
            className={CELL_TRIGGER_CLASS}
          />
        }
      >
        {props.trigger}
        <CellChevron />
      </MenuTrigger>
      <MenuPopup align="start">{props.children}</MenuPopup>
    </Menu>
  );
}

/** What the project cell shows. The static row and the editable cell share it, so nothing shifts. */
export function ProjectFace({ name }: { readonly name: string | null }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1 text-xs",
        name ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <FolderIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{name ?? "No project"}</span>
    </span>
  );
}

/** What the due cell shows: the date in words, red text only when overdue. */
export function DueFace({ task, now }: { readonly task: TaskView; readonly now: number }) {
  const text = task.status === "done" ? null : formatDue(task.due, now);
  const overdue = text?.startsWith("Overdue") ?? false;
  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1 text-xs tabular-nums",
        overdue ? "font-medium text-error-foreground" : "text-muted-foreground",
      )}
    >
      <CalendarClockIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{text ?? (task.due ? task.due : "No date")}</span>
    </span>
  );
}

export function StatusCell(props: {
  readonly task: TaskView;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, actions } = props;
  return (
    <EditableMenu
      label={`Status: ${statusLabel(task.status)}. Change`}
      disabled={props.busy || !actions.canEdit}
      trigger={<StatusBadge status={task.status} />}
    >
      <MenuRadioGroup
        value={task.status}
        onValueChange={(value) => {
          if (value !== task.status) actions.setStatus(task, value as TaskBoardTaskStatus);
        }}
      >
        {STATUSES.map((status) => (
          <MenuRadioItem closeOnClick key={status} value={status}>
            {statusLabel(status)}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </EditableMenu>
  );
}

export function PriorityCell(props: {
  readonly task: TaskView;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, actions } = props;
  return (
    <EditableMenu
      label={`Priority: ${priorityLabel(task.priority)}. Change`}
      disabled={props.busy || !actions.canEdit}
      trigger={<PriorityBadge priority={task.priority} />}
    >
      <MenuRadioGroup
        value={task.priority}
        onValueChange={(value) => {
          if (value !== task.priority) actions.setPriority(task, value as TaskBoardTaskPriority);
        }}
      >
        {PRIORITIES.map((priority) => (
          <MenuRadioItem closeOnClick key={priority} value={priority}>
            {priorityLabel(priority)}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </EditableMenu>
  );
}

export function ProjectCell(props: {
  readonly task: TaskView;
  readonly name: string | null;
  readonly context: TaskContext;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, actions, context } = props;
  const linked = context.projects.some((project) => project.slug === task.section)
    ? task.section
    : NO_PROJECT;
  return (
    <EditableMenu
      label={`Project: ${props.name ?? "None"}. Change`}
      disabled={props.busy || !actions.canEdit}
      trigger={<ProjectFace name={props.name} />}
    >
      <MenuRadioGroup
        value={linked}
        onValueChange={(value) => {
          if (value !== linked) actions.linkProject(task, value === NO_PROJECT ? null : value);
        }}
      >
        {context.projects.map((project) => (
          <MenuRadioItem closeOnClick key={project.slug} value={project.slug}>
            {project.name}
          </MenuRadioItem>
        ))}
        {context.projects.length > 0 ? <MenuSeparator /> : null}
        <MenuRadioItem closeOnClick value={NO_PROJECT}>
          No project
        </MenuRadioItem>
      </MenuRadioGroup>
    </EditableMenu>
  );
}

export function OwnerEditCell(props: {
  readonly task: TaskView;
  readonly context: TaskContext;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, actions, context } = props;
  const owner = ownerOf(task, context.team);
  const value = ownerPickerValue(context.team, owner) ?? ANYONE;
  const items = ownerPickerItems(context.team, owner);
  return (
    <EditableMenu
      label={`Owner: ${owner ?? "Anyone"}. Change`}
      disabled={props.busy || !actions.canEdit}
      trigger={
        owner ? (
          <OwnerCell task={task} team={context.team} />
        ) : (
          // An empty owner stays blank until a pointer or focus reaches the cell.
          <span className="min-h-5 min-w-8 text-muted-foreground text-xs opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 pointer-coarse:opacity-100">
            Take
          </span>
        )
      }
    >
      <MenuRadioGroup
        value={value}
        onValueChange={(next) => {
          if (next !== value) actions.setAssignee(task, next === ANYONE ? null : next);
        }}
      >
        {items.map((item) => (
          <MenuRadioItem closeOnClick key={item.value} value={item.value}>
            {item.label}
          </MenuRadioItem>
        ))}
        {items.length > 0 ? <MenuSeparator /> : null}
        <MenuRadioItem closeOnClick value={ANYONE}>
          Anyone (available to take)
        </MenuRadioItem>
      </MenuRadioGroup>
    </EditableMenu>
  );
}

/** The due date: a quiet chip that opens a small editor with the date field and a clear button. */
export function DueEditCell(props: {
  readonly task: TaskView;
  readonly now: number;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, actions } = props;
  const [open, setOpen] = useState(false);
  const text = task.status === "done" ? null : formatDue(task.due, props.now);
  const save = (due: string | null) => {
    setOpen(false);
    if (due !== (task.due ?? null)) actions.setDue(task, due);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Due: ${text ?? "none"}. Change`}
            disabled={props.busy || !actions.canEdit}
            className={CELL_TRIGGER_CLASS}
          />
        }
      >
        <DueFace task={task} now={props.now} />
        <CellChevron />
      </PopoverTrigger>
      <PopoverPopup align="start" width="sm">
        <div className="flex items-center gap-2">
          <Input
            type="date"
            size="sm"
            aria-label="Due date"
            defaultValue={task.due ?? ""}
            onChange={(event) => {
              if (event.target.validity.valid && event.target.value) save(event.target.value);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={!task.due}
            aria-label="Clear due date"
            onClick={() => save(null)}
          >
            <XIcon />
            Clear
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * The title. A click opens the task. Double click, F2 or the Rename item edits it in place:
 * Enter saves, Escape cancels, and an empty or unchanged title changes nothing.
 */
export function TitleEdit(props: {
  readonly title: string;
  readonly editing: boolean;
  readonly onCommit: (title: string) => void;
  readonly onCancel: () => void;
  readonly className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.editing) ref.current?.select();
  }, [props.editing]);
  const finish = (save: boolean) => {
    const next = ref.current?.value.trim() ?? "";
    if (save && next.length > 0 && next !== props.title) props.onCommit(next);
    else props.onCancel();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") finish(true);
    if (event.key === "Escape") finish(false);
  };
  return (
    <Input
      ref={ref}
      autoFocus
      size="sm"
      aria-label="Task title"
      defaultValue={props.title}
      maxLength={256}
      className={props.className}
      onKeyDown={onKeyDown}
      onBlur={() => finish(true)}
    />
  );
}
