import type {
  EnvironmentId,
  OrchestrationV2PendingBackgroundTask,
  ThreadId,
} from "@t3tools/contracts";
import type { FinishedBackgroundWork } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { ChevronDownIcon, ChevronRightIcon, CircleCheckIcon, CircleXIcon } from "lucide-react";
import { useState } from "react";

import { BackgroundCommandRows, commandTasks } from "./BackgroundCommandRows";
import { ThreadDetailsSection } from "./ThreadDetailsSection";

const KIND_LABEL = {
  command: "Command",
  subagent: "Subagent",
  monitor: "Monitor",
  background_task: "Task",
} as const;

const kindLabel = (kind: string) => KIND_LABEL[kind as keyof typeof KIND_LABEL] ?? "Task";

export interface ThreadBackgroundTasks {
  readonly running: ReadonlyArray<OrchestrationV2PendingBackgroundTask>;
  readonly finished: ReadonlyArray<FinishedBackgroundWork>;
}

/** Work the agent runs in the background: live items, then a history of finished ones. */
export function ThreadBackgroundTasksPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly tasks: ThreadBackgroundTasks;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const { running, finished } = props.tasks;
  if (running.length === 0 && finished.length === 0) return null;
  const commands = commandTasks(running);
  const others = running.filter((task) => task.kind !== "command");
  const failed = finished.filter((task) => task.failed).length;
  const Chevron = historyOpen ? ChevronDownIcon : ChevronRightIcon;
  return (
    <ThreadDetailsSection headingId="thread-details-background-heading" title="Background tasks">
      <div className="flex flex-col gap-1 px-2.5">
        {commands.length > 0 ? (
          <BackgroundCommandRows
            tasks={commands}
            environmentId={props.environmentId}
            threadId={props.threadId}
          />
        ) : null}
        {others.map((task) => (
          <div key={task.taskId} className="flex min-w-0 items-center gap-2 text-xs">
            <span
              aria-hidden
              className="size-1.5 shrink-0 animate-status-pulse rounded-full bg-foreground"
            />
            <span className="shrink-0 text-2xs text-muted-foreground">{kindLabel(task.kind)}</span>
            <span className="min-w-0 flex-1 truncate text-foreground/85">
              {task.description ?? task.taskId}
            </span>
          </div>
        ))}
        {finished.length > 0 ? (
          <>
            <button
              type="button"
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen((value) => !value)}
              className="flex h-6 min-w-0 cursor-pointer items-center gap-1 rounded text-left text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <Chevron aria-hidden className="size-3 shrink-0" />
              <span className="flex-1">{finished.length} finished</span>
              {failed > 0 ? (
                <span className="shrink-0 text-2xs text-destructive-foreground">
                  {failed} failed
                </span>
              ) : null}
            </button>
            {historyOpen ? (
              <ul className="m-0 flex max-h-64 list-none flex-col gap-0.5 overflow-y-auto p-0 pl-4">
                {finished.map((task) => (
                  <li key={task.taskId} className="flex min-w-0 items-center gap-2 text-2xs">
                    {task.failed ? (
                      <CircleXIcon
                        aria-label="Failed"
                        className="size-3 shrink-0 text-destructive-foreground"
                      />
                    ) : (
                      <CircleCheckIcon
                        aria-label="Done"
                        className="size-3 shrink-0 text-muted-foreground"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
                      {task.description ?? kindLabel(task.kind)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}
