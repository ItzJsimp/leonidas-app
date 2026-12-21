import type { TaskBoardTaskPriority, TaskBoardTaskStatus } from "@t3tools/contracts";
import {
  CheckIcon,
  EyeIcon,
  RotateCcwIcon,
  SparklesIcon,
  UserCheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  Maximize2Icon,
  Minimize2Icon,
  UserMinusIcon,
  XIcon,
} from "lucide-react";
import { memo, Suspense, useMemo, useState, type KeyboardEvent } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { DictationTextarea } from "~/components/voice/DictationTextarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { dropStoppingPoint, readStoppingPoint } from "@t3tools/shared/stoppingPoint";
import { OpenModeMenu } from "./TaskOpenMode";
import { TaskChats } from "./TaskChats";
import { TaskStoppingPoint } from "./TaskStoppingPoint";
import { TaskGates } from "./TaskGates";
import { ChecklistBar, PriorityBadge, StatusBadge } from "./TaskBadges";
import { Fold } from "./Fold";
import { useDutyRuns } from "./dutyRuns";
import { LiveRunSteps } from "./LiveRun";
import { TaskHistory } from "./TaskHistory";
import { PresenceChips } from "./TaskPresence";
import {
  formatDue,
  priorityLabel,
  splitDoneWhen,
  statusLabel,
  type TaskView,
} from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import type { OpenMode } from "./tasksPage.logic";

// Markdown is a large module; load it only when a task with a description is opened.
import { ActivityFold, TaskExtraSections } from "./TaskDetailSections";
import { ChatMarkdown, Description, PlainText, Property, Section } from "./TaskDetailParts";
import { TaskMoreDetails } from "./TaskMoreDetails";

const EDITABLE_STATUSES: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
  "parked",
];
const PRIORITIES: ReadonlyArray<TaskBoardTaskPriority> = ["critical", "high", "medium", "low"];

type ActionKey = "send" | "claim" | "review" | "complete" | "reopen";

function sameName(a: string | null | undefined, b: string): boolean {
  return a != null && a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** What the header needs from the page that hosts the panel: the mode, and the neighbours. */
export type TaskDetailLayout = {
  /** A phone sheet shows only previous, next and close, at 44 px. */
  readonly sheet: boolean;
  readonly fullPage: boolean;
  readonly openIn: OpenMode;
  readonly onOpenInChange: (mode: OpenMode) => void;
  readonly onToggleFullPage: () => void;
  readonly onPrevious: (() => void) | null;
  readonly onNext: (() => void) | null;
};

function TaskDetailBody(props: {
  readonly task: TaskView;
  readonly context: TaskContext;
  readonly actions: TaskActions;
  readonly onClose: () => void;
  readonly layout?: TaskDetailLayout | undefined;
}) {
  const { task, context, actions, onClose, layout } = props;
  const [note, setNote] = useState("");
  const [pressed, setPressed] = useState<ActionKey | null>(null);
  const liveRun = useDutyRuns().get(task.id);
  // A running card opens its run log; a person can still fold it.
  const [showRuns, setShowRuns] = useState(liveRun !== undefined);

  const busy = actions.isBusy(task.id);
  const closed = task.status === "done" || task.status === "parked" || task.status === "retired";
  const mine = sameName(task.claimedBy, context.member);
  const canSend = actions.canSendToAgent(task);
  const dueText = formatDue(task.due, context.now);

  const history = useMemo(
    () => task.history.toSorted((a, b) => b.timestamp - a.timestamp),
    [task.history],
  );
  const stoppingPoint = readStoppingPoint(task.description);
  const body = splitDoneWhen(dropStoppingPoint(task.description));

  const statusItems = useMemo(
    () =>
      (EDITABLE_STATUSES.includes(task.status)
        ? EDITABLE_STATUSES
        : [...EDITABLE_STATUSES, task.status]
      ).map((status) => ({ value: status, label: statusLabel(status) })),
    [task.status],
  );
  const priorityItems = useMemo(
    () => PRIORITIES.map((priority) => ({ value: priority, label: priorityLabel(priority) })),
    [],
  );
  const run = (key: ActionKey, action: () => void) => {
    setPressed(key);
    action();
  };
  const spinnerFor = (key: ActionKey) => busy && pressed === key;

  const submitNote = () => {
    const text = note.trim();
    if (text.length === 0 || busy) return;
    actions.addNote(task, text);
    setNote("");
  };
  // A typed note goes with the completion in one write, so closing with a note is one step.
  const complete = () =>
    run("complete", () => {
      actions.setStatus(task, "done", note.trim() || undefined);
      setNote("");
    });
  const onNoteKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submitNote();
    }
  };

  const sendButton = (
    <Button
      variant="outline"
      size="sm"
      disabled={busy || !canSend}
      onClick={() => run("send", () => actions.sendToAgent(task))}
    >
      {spinnerFor("send") ? <Spinner /> : <SparklesIcon />}
      Draft AI chat
    </Button>
  );

  return (
    <section
      aria-label={`Task ${task.title}`}
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
    >
      <header className="flex shrink-0 flex-col gap-3 border-b border-border p-4">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h2 className="font-semibold text-base leading-snug wrap-anywhere">{task.title}</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
            </div>
            <PresenceChips taskId={task.id} />
          </div>
          {layout ? (
            <>
              {layout.sheet ? null : (
                <>
                  <OpenModeMenu value={layout.openIn} onChange={layout.onOpenInChange} />
                  <Button
                    variant="ghost-muted"
                    size="icon-sm"
                    aria-label={layout.fullPage ? "Back to the saved mode" : "Open as full page"}
                    aria-pressed={layout.fullPage}
                    onClick={layout.onToggleFullPage}
                  >
                    {layout.fullPage ? <Minimize2Icon /> : <Maximize2Icon />}
                  </Button>
                </>
              )}
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Previous task"
                className={layout.sheet ? "size-11" : undefined}
                disabled={!layout.onPrevious}
                onClick={layout.onPrevious ?? undefined}
              >
                <ChevronUpIcon />
              </Button>
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Next task"
                className={layout.sheet ? "size-11" : undefined}
                disabled={!layout.onNext}
                onClick={layout.onNext ?? undefined}
              >
                <ChevronDownIcon />
              </Button>
            </>
          ) : null}
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label="Close task"
            className={layout?.sheet ? "size-11" : undefined}
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {closed ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => run("reopen", () => actions.setStatus(task, "todo"))}
            >
              {spinnerFor("reopen") ? <Spinner /> : <RotateCcwIcon />}
              Reopen
            </Button>
          ) : (
            <>
              <Button size="sm" disabled={busy} onClick={complete}>
                {spinnerFor("complete") ? <Spinner /> : <CheckIcon />}
                Complete
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  run("claim", () => (mine ? actions.release(task) : actions.claim(task)))
                }
              >
                {spinnerFor("claim") ? <Spinner /> : mine ? <UserMinusIcon /> : <UserCheckIcon />}
                {mine ? "Give back" : "Take"}
              </Button>
              {task.status !== "review" ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => run("review", () => actions.setStatus(task, "review"))}
                >
                  {spinnerFor("review") ? <Spinner /> : <EyeIcon />}
                  Mark in review
                </Button>
              ) : null}
            </>
          )}
          {canSend ? (
            sendButton
          ) : (
            <Tooltip>
              <TooltipTrigger render={<span className="inline-flex" tabIndex={0} />}>
                {sendButton}
              </TooltipTrigger>
              <TooltipPopup>
                Link this task to a project on this computer to send it to the AI.
              </TooltipPopup>
            </Tooltip>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 pb-16">
        {task.checkFailed ? (
          <p
            role="status"
            className="rounded-lg border border-warning/40 bg-warning/8 px-3 py-2 text-warning-foreground text-xs"
          >
            Created with the check skipped. {task.checkFailed}
          </p>
        ) : null}
        <dl
          className={cn(
            "grid items-center gap-x-3 gap-y-2",
            // Full page: two columns of label and value, side by side.
            layout?.fullPage
              ? "grid-cols-[6.5rem_minmax(0,1fr)_6.5rem_minmax(0,1fr)]"
              : "grid-cols-[6.5rem_minmax(0,1fr)]",
          )}
        >
          <Property label="Status">
            <Select
              value={task.status}
              items={statusItems}
              onValueChange={(value) => {
                if (value && value !== task.status) {
                  actions.setStatus(task, value as TaskBoardTaskStatus);
                }
              }}
            >
              <SelectTrigger size="sm" aria-label="Status" disabled={busy}>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {statusItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Property>
          <Property label="Priority">
            <Select
              value={task.priority}
              items={priorityItems}
              onValueChange={(value) => {
                if (value && value !== task.priority) {
                  actions.setPriority(task, value as TaskBoardTaskPriority);
                }
              }}
            >
              <SelectTrigger size="sm" aria-label="Priority" disabled={busy}>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {priorityItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Property>
          <Property label="Due">
            <div className="flex flex-col gap-1">
              <Input
                key={`${task.id}:${task.due ?? ""}`}
                type="date"
                aria-label="Due date"
                defaultValue={task.due ?? ""}
                disabled={busy || !actions.canEdit}
                onBlur={(event) => {
                  const due = event.target.value || null;
                  if (event.target.validity.valid && due !== (task.due ?? null))
                    actions.setDue(task, due);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
              {dueText ? (
                <span
                  className={dueText.startsWith("Overdue") ? "text-destructive-foreground" : ""}
                >
                  {dueText}
                  <span className="text-muted-foreground"> · {task.due}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">No due date</span>
              )}
            </div>
          </Property>
          {task.labels.length > 0 ? (
            <Property label="Labels">
              <div className="flex flex-wrap gap-1.5">
                {task.labels.map((label) => (
                  <Badge key={label} variant="outline">
                    {label}
                  </Badge>
                ))}
              </div>
            </Property>
          ) : null}
        </dl>

        {body.gates || task.checklist?.total ? (
          <Section title="Done when">
            <ChecklistBar checklist={task.checklist} />
            {task.gates && task.gates.length > 0 ? (
              <TaskGates task={task} actions={actions} busy={busy} />
            ) : body.gates ? (
              <Suspense fallback={<PlainText text={body.gates} />}>
                <ChatMarkdown text={body.gates} cwd={undefined} className="text-sm" />
              </Suspense>
            ) : null}
          </Section>
        ) : null}

        {stoppingPoint ? (
          <TaskStoppingPoint text={stoppingPoint} task={task} actions={actions} />
        ) : null}
        <TaskChats task={task} actions={actions} />

        <Section title="Note">
          <div className="flex flex-col gap-2">
            <DictationTextarea
              size="sm"
              aria-label="Add a note"
              placeholder="Add a note. Complete saves it too."
              value={note}
              disabled={busy}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={onNoteKeyDown}
            />
            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                disabled={busy || note.trim().length === 0}
                onClick={submitNote}
              >
                Add note
              </Button>
            </div>
          </div>
        </Section>

        {body.rest.length > 0 ? (
          <Section title="Description">
            <Description key={task.id} text={body.rest} />
          </Section>
        ) : null}

        <TaskExtraSections task={task} />

        <TaskMoreDetails task={task} context={context} actions={actions} busy={busy} />
        <ActivityFold history={history} now={context.now} />
        <Fold title="Runs" onToggle={setShowRuns} defaultOpen={liveRun !== undefined}>
          {liveRun ? <LiveRunSteps run={liveRun} /> : null}
          {showRuns ? <TaskHistory taskId={task.id} /> : null}
        </Fold>
      </div>
    </section>
  );
}

/** The single place to read and drive one task: properties, sharing, description, activity. */
export const TaskDetailPanel = memo(function TaskDetailPanel(props: {
  readonly task: TaskView;
  readonly context: TaskContext;
  readonly actions: TaskActions;
  readonly onClose: () => void;
  readonly layout?: TaskDetailLayout | undefined;
}) {
  // Keyed so the note draft, spinner and description expansion never leak between tasks.
  return <TaskDetailBody key={props.task.id} {...props} />;
});
