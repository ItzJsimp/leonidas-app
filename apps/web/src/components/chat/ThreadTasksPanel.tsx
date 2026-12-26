import type {
  EnvironmentId,
  OrchestrationV2PendingBackgroundTask,
  ThreadId,
} from "@t3tools/contracts";
import { backgroundCommandText } from "@t3tools/shared/describeCommand";
import type { FinishedBackgroundWork } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon, CircleCheckIcon, CircleXIcon } from "lucide-react";
import { useState } from "react";

import { StatusBadge } from "../taskBoard/TaskBadges";
import { BackgroundCommandRows, commandTasks } from "./BackgroundCommandRows";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { useLinkedTask } from "./useLinkedTask";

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

const NO_BACKGROUND: ThreadBackgroundTasks = { running: [], finished: [] };

/**
 * Everything this chat works on: its task cards, then the work its agent runs in the background.
 */
export function ThreadTasksPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly tasks?: ThreadBackgroundTasks | undefined;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const navigate = useNavigate();
  // The task bar above the message box polls this read, so the panel adds none.
  const { cards } = useLinkedTask(props.environmentId, props.threadId, false);
  const { running, finished } = props.tasks ?? NO_BACKGROUND;
  const hasBackground = running.length > 0 || finished.length > 0;
  if (cards.length === 0 && !hasBackground) return null;
  const commands = commandTasks(running);
  const others = running.filter((task) => task.kind !== "command");
  const failed = finished.filter((task) => task.failed).length;
  const Chevron = historyOpen ? ChevronDownIcon : ChevronRightIcon;
  return (
    <ThreadDetailsSection headingId="thread-details-background-heading" title="Tasks">
      <div className="flex flex-col gap-1 px-2.5">
        {cards.length > 0 ? (
          <ul className="m-0 flex max-h-64 list-none flex-col overflow-y-auto p-0">
            {cards.map((card) => (
              <li key={card.id}>
                <button
                  type="button"
                  onClick={() => void navigate({ to: "/tasks", search: { task: card.id } })}
                  className="flex min-h-7 w-full min-w-0 cursor-pointer items-center gap-2 rounded text-left text-xs text-foreground/85 transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-sm:min-h-11"
                >
                  <span className="min-w-0 flex-1 truncate">{card.title}</span>
                  <StatusBadge status={card.status} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {cards.length > 0 && hasBackground ? (
          <p className="mt-1 text-2xs text-muted-foreground">Background</p>
        ) : null}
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
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {task.kind === "command"
                        ? backgroundCommandText(task).label
                        : (task.description ?? kindLabel(task.kind))}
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
