import type { TaskBoardTask, TaskBoardTaskPriority, TaskBoardTaskStatus } from "@t3tools/contracts";
import {
  ArchiveIcon,
  BanIcon,
  CalendarClockIcon,
  ChevronsUpIcon,
  ChevronUpIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleIcon,
  ClockAlertIcon,
  EyeIcon,
  PauseIcon,
  UsersIcon,
} from "lucide-react";
import type { ComponentType, CSSProperties, ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";
import { formatDue, priorityLabel, statusLabel, taskFlags } from "./taskBoard.logic";

// White text on a solid, darkened mix of one token (DESIGN.md: never coloured text on a tint).
// Each hue has one job: state blue is work in progress, violet waits on a human, rose is stuck,
// green is done. Red stays with the main button. Measured against white text in Graphite: review 5.3, blocked 5.2, done 5.1 (dark).
// The fills are inline because the theme has no review, blocked or done token yet.
const SOLID_WHITE = "border-transparent text-white";
const solid = (token: string, percent: number): CSSProperties => ({
  backgroundColor: `color-mix(in oklch, var(${token}) ${percent}%, black)`,
});
const OVERDUE_STYLE = solid("--color-error", 85);

type ChipLook = {
  readonly className: string;
  readonly style?: CSSProperties;
  readonly icon: ComponentType;
};

const STATUS_CHIP: Record<TaskBoardTaskStatus, ChipLook> = {
  todo: { className: "bg-secondary text-secondary-foreground", icon: CircleIcon },
  in_progress: { className: "bg-state text-state-foreground", icon: CircleDotIcon },
  review: { className: SOLID_WHITE, style: solid("--color-series-2", 75), icon: EyeIcon },
  blocked: { className: SOLID_WHITE, style: solid("--color-error", 85), icon: BanIcon },
  done: { className: SOLID_WHITE, style: solid("--color-success", 75), icon: CircleCheckIcon },
  parked: { className: "border-input bg-background text-muted-foreground", icon: PauseIcon },
  retired: { className: "border-input bg-background text-muted-foreground", icon: ArchiveIcon },
};

/** The class and fill for a status chip, so the Calendar can wear the same look as the Table. */
export function statusChipProps(status: TaskBoardTaskStatus) {
  const { className, style } = STATUS_CHIP[status];
  return { className, style };
}

/** A small solid chip. The Badge component has no solid status variants yet. */
function Chip(props: {
  readonly className: string;
  readonly style?: CSSProperties | undefined;
  readonly status?: TaskBoardTaskStatus;
  readonly children: ReactNode;
}) {
  return (
    <span
      data-slot="badge"
      data-status={props.status}
      style={props.style}
      className={cn(
        "inline-flex h-4.5 min-w-0 max-w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-sm border px-1 font-medium text-xs [&_svg]:pointer-events-none [&_svg]:size-3 [&_svg]:shrink-0",
        props.className,
      )}
    >
      {props.children}
    </span>
  );
}

export function StatusBadge({ status }: { readonly status: TaskBoardTaskStatus }) {
  const { className, style, icon: Icon } = STATUS_CHIP[status];
  return (
    <Chip className={className} style={style} status={status}>
      <Icon />
      <span className="truncate">{statusLabel(status)}</span>
    </Chip>
  );
}

// Priority is a colored word with an arrow, no chip box. Critical is rose, high is amber.
const PRIORITY_TEXT: Record<TaskBoardTaskPriority, string> = {
  critical: "text-error-foreground",
  high: "text-warning-foreground",
  medium: "text-foreground",
  low: "text-muted-foreground",
};

export function PriorityBadge({ priority }: { readonly priority: TaskBoardTaskPriority }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-xs [&_svg]:size-3.5 [&_svg]:shrink-0",
        PRIORITY_TEXT[priority],
      )}
    >
      {priority === "critical" ? (
        <ChevronsUpIcon aria-hidden />
      ) : priority === "high" ? (
        <ChevronUpIcon aria-hidden />
      ) : null}
      {priorityLabel(priority)}
    </span>
  );
}

/** Shows nothing when the task has no due date. */
export function DueChip({
  due,
  now,
}: {
  readonly due: string | null | undefined;
  readonly now: number;
}) {
  const text = formatDue(due, now);
  if (!text) return null;
  const overdue = text.startsWith("Overdue");
  return (
    <Chip
      className={overdue ? SOLID_WHITE : "border-input bg-background text-foreground"}
      style={overdue ? OVERDUE_STYLE : undefined}
    >
      {overdue ? <CircleAlertIcon /> : <CalendarClockIcon />}
      {text}
    </Chip>
  );
}

/** Marks a task that collaborators can see on the project's shared board. */
export function SharedBadge({
  task,
}: {
  readonly task: Pick<TaskBoardTask, "shared" | "sharedBy">;
}) {
  if (!task.shared) return null;
  return (
    <Badge variant="outline">
      <UsersIcon className="text-info-foreground" />
      {task.sharedBy ? `Shared by ${task.sharedBy}` : "Shared"}
    </Badge>
  );
}

/**
 * Done-when progress as a thin bar with a count. It follows the progress rule in DESIGN.md: the
 * state colour, green only when every item is done. Renders nothing for cards without a checklist.
 */
export function ChecklistBar({ checklist }: { readonly checklist: TaskBoardTask["checklist"] }) {
  if (!checklist || checklist.total === 0) return null;
  const percent = Math.round((checklist.done / checklist.total) * 100);
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={checklist.total}
        aria-valuenow={checklist.done}
        aria-label="Checklist progress"
        className="h-1 w-16 overflow-hidden rounded-full bg-muted-foreground/70"
      >
        <div
          className={cn(
            "h-full w-full rounded-full transition-transform duration-240 ease-drawer motion-reduce:transition-none",
            percent >= 100 ? "bg-success" : "bg-state",
          )}
          style={{ transform: `translateX(${percent - 100}%)` }}
        />
      </div>
      <span className="tabular-nums">
        {checklist.done}/{checklist.total}
      </span>
    </div>
  );
}

/** Stale (no change for 21 days) and No gates (no "Done when" list) flags, each an icon and a word. */
export function TaskFlagChips({
  task,
  now,
}: {
  readonly task: Pick<TaskBoardTask, "status" | "updatedAt" | "checklist">;
  readonly now: number;
}) {
  const flags = taskFlags(task, now);
  return (
    <>
      {flags.stale ? (
        <Badge variant="outline">
          <ClockAlertIcon className="text-warning-foreground" />
          Stale
        </Badge>
      ) : null}
      {flags.noGates ? (
        <Badge variant="outline">
          <CircleDashedIcon />
          No gates
        </Badge>
      ) : null}
    </>
  );
}
