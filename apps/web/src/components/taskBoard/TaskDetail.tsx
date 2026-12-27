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
import { ownerOf, ownerPickerItems, ownerPickerValue } from "./owner.logic";
import { DateRow, OwnerValue, PROPERTY_ROWS_CLASS, SelectRow } from "./TaskPropertyRows";
import { TaskCustomRows } from "./TaskCustomRows";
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
import { Tip } from "~/components/twoState/Tip";

const EDITABLE_STATUSES: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
  "parked",
];
const NO_PROJECT_VALUE = "__no-project__";
const ANYONE_VALUE = "__anyone__";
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
  const owner = ownerOf(task, context.team);
  const ownerItems = ownerPickerItems(context.team, owner).concat({
    value: ANYONE_VALUE,
    label: "Anyone (available to take)",
  });
  const ownerValue = ownerPickerValue(context.team, owner);
  const linkedSlug = task.section === "general" ? null : task.section;
  const projectItems = [
    { value: NO_PROJECT_VALUE, label: "No project" },
    ...context.projects.map((project) => ({ value: project.slug, label: project.name })),
  ];
  if (linkedSlug !== null && !projectItems.some((item) => item.value === linkedSlug)) {
    projectItems.push({ value: linkedSlug, label: task.project });
  }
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
                  <Tip text={layout.fullPage ? "Back to the saved mode" : "Open as full page"}>
                    <Button
                      variant="ghost-muted"
                      size="icon-sm"
                      aria-label={layout.fullPage ? "Back to the saved mode" : "Open as full page"}
                      aria-pressed={layout.fullPage}
                      onClick={layout.onToggleFullPage}
                    >
                      {layout.fullPage ? <Minimize2Icon /> : <Maximize2Icon />}
                    </Button>
                  </Tip>
                </>
              )}
              <Tip text="Previous task">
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
              </Tip>
              <Tip text="Next task">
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
              </Tip>
            </>
          ) : null}
          <Tip text="Close task">
            <Button
              variant="ghost-muted"
              size="icon-sm"
              aria-label="Close task"
              className={layout?.sheet ? "size-11" : undefined}
              onClick={onClose}
            >
              <XIcon />
            </Button>
          </Tip>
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
            PROPERTY_ROWS_CLASS,
            // Full page: two columns of label and value, side by side.
            layout?.fullPage ? "grid-cols-[7.5rem_minmax(0,1fr)_7.5rem_minmax(0,1fr)]" : "",
          )}
        >
          <SelectRow
            label="Status"
            value={task.status}
            items={statusItems}
            display={<StatusBadge status={task.status} />}
            disabled={busy}
            onChange={(value) => {
              if (value !== task.status) actions.setStatus(task, value as TaskBoardTaskStatus);
            }}
          />
          <SelectRow
            label="Priority"
            value={task.priority}
            items={priorityItems}
            display={<PriorityBadge priority={task.priority} />}
            disabled={busy}
            onChange={(value) => {
              if (value !== task.priority)
                actions.setPriority(task, value as TaskBoardTaskPriority);
            }}
          />
          <SelectRow
            label="Project"
            value={linkedSlug ?? NO_PROJECT_VALUE}
            items={projectItems}
            empty={linkedSlug === null}
            disabled={busy}
            onChange={(value) => {
              const next = value === NO_PROJECT_VALUE ? null : value;
              if (next !== linkedSlug) actions.linkProject(task, next);
            }}
          />
          <SelectRow
            label="Owner"
            value={ownerValue ?? ANYONE_VALUE}
            items={ownerItems}
            empty={ownerValue === null}
            display={ownerValue === null ? undefined : <OwnerValue name={owner ?? ownerValue} />}
            disabled={busy || !actions.canEdit}
            onChange={(value) => {
              const next = value === ANYONE_VALUE ? null : value;
              if (next !== ownerValue) actions.setAssignee(task, next);
            }}
          />
          <DateRow
            label="Due"
            value={task.due ?? ""}
            display={
              dueText ? (
                <span
                  className={dueText.startsWith("Overdue") ? "text-destructive-foreground" : ""}
                >
                  {dueText}
                  <span className="text-muted-foreground"> · {task.due}</span>
                </span>
              ) : undefined
            }
            disabled={busy || !actions.canEdit}
            onCommit={(due) => actions.setDue(task, due || null)}
          />
          <TaskCustomRows task={task} context={context} actions={actions} busy={busy} />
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
