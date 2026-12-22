import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, TaskBoardTaskStatus, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { CheckIcon, ExternalLinkIcon, ListTodoIcon, Undo2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useQuietThreadShell } from "~/state/entities";

import { ChecklistBar, StatusBadge } from "../taskBoard/TaskBadges";
import { PresenceChips, TaskPresenceProvider } from "../taskBoard/TaskPresence";
import { priorityLabel } from "../taskBoard/taskBoard.logic";
import { lastNote } from "./linkedTask.logic";
import { ComposerBanner } from "./ComposerBanner";
import { PlanBody, usePlanLine } from "./LivePlan";
import { startSendBackDraft } from "./sendBackDraft";
import { announcement, barShows, barText } from "./taskBar.logic";
import { useTaskBarStore } from "./taskBarStore";
import { useLinkedTask } from "./useLinkedTask";

/** How long an approved card stays on screen as Done before the bar hides. */
const DONE_LINGER_MS = 4_000;

/**
 * Tells a screen reader that the chat's card moved to review or done. It lives apart from the bar,
 * so it stays mounted while the bar hides and shows.
 */
export function TaskNotice(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const { task } = useLinkedTask(props.environmentId, props.threadId, false);
  const [spoken, setSpoken] = useState("");
  const previous = useRef<{ id: string; status: TaskBoardTaskStatus } | null>(null);

  const taskId = task?.id;
  const status = task?.status;
  const title = task?.title;
  useEffect(() => {
    if (!taskId || !status || title === undefined) return;
    const before = previous.current?.id === taskId ? previous.current.status : null;
    previous.current = { id: taskId, status };
    if (before === null || before === status) return;
    // Empty between notices, so the same words are new text at the next review.
    setSpoken(announcement(before, { status, title }) ?? "");
  }, [taskId, status, title]);

  return (
    <div role="status" aria-live="polite" className="sr-only">
      {spoken}
    </div>
  );
}

/**
 * The one place a chat shows its task card: the tab that sits directly on the message box. It is
 * one line that opens to the full card and, at review, to the decision.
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
  const panelId = useId();
  const planLine = usePlanLine(props.environmentId, props.threadId);
  const [justDone, setJustDone] = useState(false);
  const previous = useRef<{ id: string; status: TaskBoardTaskStatus } | null>(null);

  const taskId = task?.id;
  const status = task?.status;
  useEffect(() => {
    if (!taskId || !status) return;
    const before = previous.current?.id === taskId ? previous.current.status : null;
    previous.current = { id: taskId, status };
    if (before !== null && before !== status && status === "done") setJustDone(true);
  }, [taskId, status]);

  useEffect(() => {
    if (!justDone) return;
    const timer = window.setTimeout(() => setJustDone(false), DONE_LINGER_MS);
    return () => window.clearTimeout(timer);
  }, [justDone]);

  if (!task || !barShows(task.status, justDone)) return null;

  const inReview = task.status === "review";
  const isDone = task.status === "done";
  const working = !inReview && !isDone && shell?.runtime?.status === "running";
  const kind = "Task card";
  const note = inReview ? lastNote(task) : null;
  const open = expanded && !isDone;
  const meta = [kind, priorityLabel(task.priority), task.projectSlug].filter(Boolean).join(" · ");

  const sendBack = () => {
    void update({ status: "in_progress", note: "Sent back from chat" }, "Could not send back");
    startSendBackDraft(scopeThreadRef(props.environmentId, props.threadId));
  };
  const approve = (note: string) =>
    void update({ status: "done", note }, "Could not close the card");

  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root role="region" aria-label={`${kind}: ${task.title}`}>
        <ComposerBanner.Row
          className="transition-colors hover:bg-accent/40 max-sm:min-h-9"
          render={
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              disabled={isDone}
              onClick={() => setExpanded(!expanded)}
            />
          }
        >
          <ComposerBanner.Icon>
            <ListTodoIcon className="text-state" />
          </ComposerBanner.Icon>
          <ComposerBanner.Content className="gap-2">
            {working ? (
              <span className="flex shrink-0 items-center gap-1.5">
                <ComposerBanner.Dot className="text-warning motion-safe:animate-pulse" />
                Working now
              </span>
            ) : (
              <StatusBadge status={task.status} />
            )}
            <span
              aria-live={planLine ? "polite" : undefined}
              className={cn(
                "min-w-0 truncate",
                open ? "text-muted-foreground" : "font-medium text-foreground",
              )}
            >
              {open ? meta : (planLine ?? barText(task, working))}
            </span>
          </ComposerBanner.Content>
          {isDone ? null : (
            <ComposerBanner.Actions>
              <ComposerBanner.ToggleIcon expanded={open} />
            </ComposerBanner.Actions>
          )}
        </ComposerBanner.Row>
        {open ? (
          <ComposerBanner.Body id={panelId} className="pt-0.5 pe-1 pb-1 max-sm:pe-2">
            <p className="text-sm font-semibold text-foreground">{task.title}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <ChecklistBar checklist={task.checklist} />
              <TaskPresenceProvider tasks={[task]}>
                <PresenceChips taskId={task.id} />
              </TaskPresenceProvider>
            </div>
            {note ? <p className="mt-1.5 text-foreground">{note}</p> : null}
            <div className="mt-2">
              <PlanBody environmentId={props.environmentId} threadId={props.threadId} />
            </div>
            <div className="mt-2 flex flex-wrap justify-end gap-2 max-sm:grid max-sm:grid-cols-2">
              <Button
                variant="outline"
                size="xs"
                className="max-sm:h-9"
                onClick={() => void navigate({ to: "/tasks", search: { task: task.id } })}
              >
                <ExternalLinkIcon aria-hidden />
                Open card
              </Button>
              {inReview ? (
                <>
                  <Button variant="outline" size="xs" className="max-sm:h-9" onClick={sendBack}>
                    <Undo2Icon aria-hidden />
                    Send back
                  </Button>
                  <Button
                    size="xs"
                    className="max-sm:col-span-2 max-sm:h-9"
                    onClick={() => approve("Approved in chat")}
                  >
                    <CheckIcon aria-hidden />
                    Approve and close
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  size="xs"
                  className="max-sm:h-9"
                  onClick={() => approve("Marked done in chat")}
                >
                  <CheckIcon aria-hidden />
                  Mark done
                </Button>
              )}
            </div>
          </ComposerBanner.Body>
        ) : null}
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}
