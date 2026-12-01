import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, TaskBoardTaskStatus, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import {
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  ListTodoIcon,
  Undo2Icon,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useQuietThreadShell } from "~/state/entities";

import { ChecklistBar, StatusBadge } from "../taskBoard/TaskBadges";
import { PresenceChips, TaskPresenceProvider } from "../taskBoard/TaskPresence";
import { priorityLabel } from "../taskBoard/taskBoard.logic";
import { lastNote } from "./linkedTask.logic";
import { startSendBackDraft } from "./sendBackDraft";
import { announcement, barShows } from "./taskBar.logic";
import { useTaskBarStore } from "./taskBarStore";
import { useLinkedTask } from "./useLinkedTask";

/** How long an approved card stays on screen as Done before the bar hides. */
const DONE_LINGER_MS = 4_000;

/**
 * The one place a chat shows its task card: a one-line bar on the message box that opens to the
 * full card and, at review, to the decision.
 */
export function TaskBar(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  // The header chip is gone, so this bar is the one caller per chat that polls.
  const { task, update } = useLinkedTask(props.environmentId, props.threadId, true);
  const shell = useQuietThreadShell(scopeThreadRef(props.environmentId, props.threadId));
  const navigate = useNavigate();
  const expanded = useTaskBarStore((state) => state.expanded);
  const setExpanded = useTaskBarStore((state) => state.setExpanded);
  const syncReview = useTaskBarStore((state) => state.syncReview);
  const panelId = useId();
  const [justDone, setJustDone] = useState(false);
  const [spoken, setSpoken] = useState("");
  const previous = useRef<{ id: string; status: TaskBoardTaskStatus } | null>(null);

  const taskId = task?.id;
  const status = task?.status;
  const title = task?.title;
  useEffect(() => {
    if (!taskId || !status || title === undefined) return;
    syncReview({ id: taskId, status });
    const before = previous.current?.id === taskId ? previous.current.status : null;
    previous.current = { id: taskId, status };
    if (before === null || before === status) return;
    // Empty between notices, so the same words are new text at the next review.
    setSpoken(announcement(before, { status, title }) ?? "");
    if (status === "done") setJustDone(true);
  }, [taskId, status, title, syncReview]);

  useEffect(() => {
    if (!justDone) return;
    const timer = window.setTimeout(() => setJustDone(false), DONE_LINGER_MS);
    return () => window.clearTimeout(timer);
  }, [justDone]);

  // The live region stays mounted while the bar hides and shows, so a screen reader hears it change.
  const withNotice = (content: ReactNode) => (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {spoken}
      </div>
      {content}
    </>
  );
  if (!task || !barShows(task.status, justDone)) return withNotice(null);

  const inReview = task.status === "review";
  const isDone = task.status === "done";
  const working = !inReview && !isDone && shell?.runtime?.status === "running";
  const kind = task.kind === "agent_run" ? "Task" : "Task card";
  const note = inReview ? lastNote(task) : null;
  const open = expanded && !isDone;
  const meta = [kind, priorityLabel(task.priority), task.projectSlug].filter(Boolean).join(" · ");

  const sendBack = () => {
    void update({ status: "in_progress", note: "Sent back from chat" }, "Could not send back");
    startSendBackDraft(scopeThreadRef(props.environmentId, props.threadId));
  };
  const approve = (note: string) =>
    void update({ status: "done", note }, "Could not close the card");

  return withNotice(
    <section
      aria-label={`${kind}: ${task.title}`}
      className="@container rounded-t-2xl border-b border-border bg-surface-raised"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={isDone}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full min-w-0 items-center gap-2.5 rounded-t-2xl px-3 py-1.5 text-start transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-ring max-sm:min-h-11 sm:px-4"
      >
        <ListTodoIcon aria-hidden className="size-4 shrink-0 text-state" />
        {working ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs">
            <span
              aria-hidden
              className="size-2 rounded-full bg-warning motion-safe:animate-pulse"
            />
            Working now
          </span>
        ) : (
          <StatusBadge status={task.status} />
        )}
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            open ? "text-xs text-muted-foreground" : "text-sm font-medium",
          )}
        >
          {open ? meta : task.title}
        </span>
        {isDone ? null : (
          <ChevronDownIcon
            aria-hidden
            className={cn("size-4 shrink-0 text-muted-foreground", open && "rotate-180")}
          />
        )}
      </button>
      {open ? (
        <div id={panelId} className="px-3 pb-2.5 sm:px-4">
          <p className="text-sm font-semibold">{task.title}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <ChecklistBar checklist={task.checklist} />
            <TaskPresenceProvider tasks={[task]}>
              <PresenceChips taskId={task.id} />
            </TaskPresenceProvider>
          </div>
          {note ? <p className="mt-2 text-sm text-foreground">{note}</p> : null}
          <div className="mt-2.5 flex flex-wrap justify-end gap-2 max-sm:grid max-sm:grid-cols-2">
            <Button
              variant="outline"
              size="sm"
              className="max-sm:h-11"
              onClick={() => void navigate({ to: "/tasks", search: { task: task.id } })}
            >
              <ExternalLinkIcon aria-hidden />
              Open card
            </Button>
            {inReview ? (
              <>
                <Button variant="outline" size="sm" className="max-sm:h-11" onClick={sendBack}>
                  <Undo2Icon aria-hidden />
                  Send back
                </Button>
                <Button
                  size="sm"
                  className="max-sm:col-span-2 max-sm:h-11"
                  onClick={() => approve("Approved in chat")}
                >
                  <CheckIcon aria-hidden />
                  Approve and close
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="max-sm:h-11"
                onClick={() => approve("Marked done in chat")}
              >
                <CheckIcon aria-hidden />
                Mark done
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </section>,
  );
}
