import type { DutyRun, TaskBoardTaskStatus } from "@t3tools/contracts";
import { stepProgress } from "@t3tools/shared/livePlan";
import { BotIcon, ClockAlertIcon, EllipsisIcon, UsersIcon } from "lucide-react";
import { memo, type DragEvent } from "react";

import { Button } from "~/components/ui/button";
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
import { LiveRunStrip } from "./LiveRun";
import { hasActiveAgent, type AssignableAgent } from "./owner.logic";
import { PriorityBadge } from "./TaskBadges";
import { formatDue, statusLabel, taskFlags, type TaskView } from "./taskBoard.logic";
import { PresenceChips } from "./TaskPresence";
import { moveTargets } from "./taskRows";
import { useLiveSubSteps } from "./useLiveSubSteps";

export type CardHandlers = {
  readonly onSelect: (task: TaskView) => void;
  readonly onMove: (task: TaskView, status: TaskBoardTaskStatus) => void;
  readonly onStep: (task: TaskView, direction: -1 | 1) => void;
  readonly onSend: (task: TaskView) => void;
  readonly onAssign: (task: TaskView, agent: string) => void;
  readonly onDragStart: (event: DragEvent<HTMLElement>, task: TaskView) => void;
  readonly onDragEnd: () => void;
};

type BoardCardProps = CardHandlers & {
  /** The conditional color of this task, or nothing. */
  readonly tint: string | undefined;
  readonly task: TaskView;
  readonly run: DutyRun | undefined;
  readonly selected: boolean;
  readonly busy: boolean;
  readonly dragging: boolean;
  /** The edge a dropped card would land on. */
  readonly dropEdge: "before" | "after" | null;
  readonly now: number;
  /** The project and the shown custom properties, as one line of text. */
  readonly detail: string;
  /** The owner's name, or null when nobody owns the task or the property is hidden. */
  readonly owner: string | null;
  readonly showPriority: boolean;
  readonly showDue: boolean;
  readonly showGates: boolean;
  readonly agents: ReadonlyArray<AssignableAgent>;
  readonly canSend: boolean;
};

/** The step the working chat is on now. Mount only for a card with an agent. */
function BoardStep({ task }: { readonly task: TaskView }) {
  const steps = useLiveSubSteps(task);
  const progress = stepProgress(steps);
  if (progress === null) return null;
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-state-text text-xs">
      <span
        aria-hidden
        className="size-1.5 shrink-0 rounded-full bg-state motion-safe:animate-pulse"
      />
      <span className="truncate">
        Step {progress.current} of {progress.total} · {steps[progress.current - 1]?.text}
      </span>
    </p>
  );
}

function CardMenu(
  props: Pick<
    BoardCardProps,
    "task" | "busy" | "canSend" | "agents" | "onMove" | "onStep" | "onSend" | "onAssign"
  >,
) {
  const { task } = props;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={`Actions for ${task.title}`}
            disabled={props.busy}
            size="icon-xs"
            variant="ghost-muted"
          />
        }
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        {props.canSend ? (
          <>
            <MenuItem onClick={() => props.onSend(task)}>
              <BotIcon />
              Draft AI chat
            </MenuItem>
            <MenuSeparator />
          </>
        ) : null}
        {task.status === "done" ? null : (
          <>
            <MenuItem onClick={() => props.onStep(task, -1)}>Move up</MenuItem>
            <MenuItem onClick={() => props.onStep(task, 1)}>Move down</MenuItem>
          </>
        )}
        <MenuGroup>
          <MenuGroupLabel>Move to</MenuGroupLabel>
          {moveTargets(task.status).map((status) => (
            <MenuItem key={status} onClick={() => props.onMove(task, status)}>
              {statusLabel(status)}
            </MenuItem>
          ))}
        </MenuGroup>
        {props.agents.length > 0 ? (
          <MenuGroup>
            <MenuGroupLabel>Assign to</MenuGroupLabel>
            {props.agents.map((agent) => (
              <MenuItem key={agent.name} onClick={() => props.onAssign(task, agent.value)}>
                {agent.name}
              </MenuItem>
            ))}
          </MenuGroup>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/** One task on the Board. Every value has a fixed place, and an empty one leaves no gap. */
export const BoardCard = memo(function BoardCard(props: BoardCardProps) {
  const { task, run, busy, now, owner, detail, dropEdge, tint } = props;
  const due = props.showDue && task.status !== "done" ? formatDue(task.due, now) : null;
  const gates = props.showGates && task.checklist?.total ? task.checklist : null;
  const { stale } = taskFlags(task, now);
  const agent = hasActiveAgent(task);
  return (
    <article
      aria-busy={busy}
      aria-current={props.selected ? "true" : undefined}
      className={cn(
        "group/card relative flex shrink-0 cursor-grab flex-col gap-1.5 rounded-lg border bg-card px-3 py-2.5 text-card-foreground active:cursor-grabbing",
        tint,
        props.selected && "ring-2 ring-ring",
        (props.dragging || busy) && "opacity-40",
        dropEdge !== null &&
          "before:absolute before:inset-x-0 before:h-0.5 before:rounded-full before:bg-state",
        dropEdge === "before" && "before:-top-1.5",
        dropEdge === "after" && "before:-bottom-1.5",
      )}
      data-task-id={task.id}
      draggable={!busy}
      onClick={() => props.onSelect(task)}
      onDragEnd={props.onDragEnd}
      onDragStart={(event) => props.onDragStart(event, task)}
    >
      <div className="flex min-h-4.5 items-center gap-2 text-xs">
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{detail}</span>
        {props.showPriority ? <PriorityBadge priority={task.priority} /> : null}
        <div
          className="absolute top-1.5 right-1.5 flex rounded-md bg-card opacity-0 focus-within:opacity-100 group-hover/card:opacity-100 has-[[data-popup-open]]:opacity-100 pointer-coarse:static pointer-coarse:-my-1 pointer-coarse:-mr-1.5 pointer-coarse:opacity-100"
          onClick={(event) => event.stopPropagation()}
        >
          <CardMenu
            agents={props.agents}
            busy={busy}
            canSend={props.canSend}
            onAssign={props.onAssign}
            onMove={props.onMove}
            onSend={props.onSend}
            onStep={props.onStep}
            task={task}
          />
        </div>
      </div>
      <button
        className="cursor-pointer text-left font-medium text-sm leading-snug outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        data-card-title
        onClick={(event) => {
          event.stopPropagation();
          props.onSelect(task);
        }}
        onKeyDown={(event) => {
          if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
          event.preventDefault();
          props.onStep(task, event.key === "ArrowUp" ? -1 : 1);
        }}
        type="button"
      >
        <span className="line-clamp-2 text-pretty wrap-anywhere">{task.title}</span>
      </button>
      {run ? <LiveRunStrip run={run} /> : agent ? <BoardStep task={task} /> : null}
      <PresenceChips taskId={task.id} />
      {owner || agent || stale || task.shared || gates || due ? (
        <div className="flex min-w-0 items-center gap-2.5 text-muted-foreground text-xs">
          <span className="flex min-w-0 flex-1 items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:shrink-0">
            {owner ? <span className="truncate">{owner}</span> : null}
            {agent ? <BotIcon aria-label="Agent working" /> : null}
            {stale ? (
              <ClockAlertIcon aria-label="Stale" className="text-warning-foreground" />
            ) : null}
            {task.shared ? <UsersIcon aria-label="Shared" /> : null}
          </span>
          {gates ? (
            <span
              aria-label={`${gates.done} of ${gates.total} Done when items`}
              className="tabular-nums"
              role="img"
            >
              {gates.done}/{gates.total}
            </span>
          ) : null}
          {due ? (
            <span
              className={cn(
                "whitespace-nowrap tabular-nums",
                due.startsWith("Overdue") && "font-medium text-error-foreground",
              )}
            >
              {due}
            </span>
          ) : null}
        </div>
      ) : null}
    </article>
  );
});
