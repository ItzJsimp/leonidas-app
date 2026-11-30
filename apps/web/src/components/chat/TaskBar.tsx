import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { CheckIcon, ExternalLinkIcon, ListTodoIcon, Undo2Icon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { useQuietThreadShell } from "~/state/entities";

import { ChecklistBar, StatusBadge } from "../taskBoard/TaskBadges";
import { priorityLabel } from "../taskBoard/taskBoard.logic";
import { lastNote } from "./linkedTask.logic";
import { startSendBackDraft } from "./sendBackDraft";
import { useLinkedTask } from "./useLinkedTask";

/**
 * The task on top of the message box while it is in progress or in review, so the user sees that
 * this chat works on a real card, and decides on it here.
 */
export function TaskStrip(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  // The header chip polls the board for this chat; this strip reads the same cache.
  const { task, update } = useLinkedTask(props.environmentId, props.threadId, false);
  const shell = useQuietThreadShell(scopeThreadRef(props.environmentId, props.threadId));
  const navigate = useNavigate();
  if (!task || (task.status !== "in_progress" && task.status !== "review")) return null;
  const inReview = task.status === "review";
  const note = inReview ? lastNote(task) : null;
  const kind = task.kind === "agent_run" ? "Task" : "Task card";

  const sendBack = () => {
    void update({ status: "in_progress", note: "Sent back from chat" }, "Could not send back");
    startSendBackDraft(scopeThreadRef(props.environmentId, props.threadId));
  };

  return (
    <section
      aria-label={`${kind}: ${task.title}`}
      className="@container rounded-t-2xl border-b border-border bg-surface-raised px-3 py-2.5 sm:px-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-state/15 text-state">
          <ListTodoIcon aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">
            {[kind, priorityLabel(task.priority), task.projectSlug].filter(Boolean).join(" · ")}
          </p>
          <p className="truncate text-sm font-semibold">{task.title}</p>
        </div>
        <div className="flex items-center gap-3 @max-xl:order-last @max-xl:w-full @max-xl:justify-between">
          {!inReview && shell?.runtime?.status === "running" ? (
            <span className="flex items-center gap-2 text-xs">
              <span
                aria-hidden
                className="size-2 rounded-full bg-warning motion-safe:animate-pulse"
              />
              Working now
            </span>
          ) : (
            <StatusBadge status={task.status} />
          )}
          <ChecklistBar checklist={task.checklist} />
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-label="Open card"
          className="shrink-0 max-sm:size-11"
          onClick={() => void navigate({ to: "/tasks", search: { task: task.id } })}
        >
          <ExternalLinkIcon aria-hidden />
          <span className="@max-xl:hidden">Open card</span>
        </Button>
      </div>
      {inReview ? (
        <>
          {note ? <p className="mt-2 text-sm text-foreground sm:ps-10">{note}</p> : null}
          <div className="mt-2.5 flex justify-end gap-2 max-sm:grid max-sm:grid-cols-[2fr_3fr]">
            <Button variant="outline" size="sm" className="max-sm:h-11" onClick={sendBack}>
              <Undo2Icon aria-hidden />
              Send back
            </Button>
            <Button
              size="sm"
              className="max-sm:h-11"
              onClick={() =>
                void update({ status: "done", note: "Approved in chat" }, "Could not approve")
              }
            >
              <CheckIcon aria-hidden />
              Approve and close
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}
