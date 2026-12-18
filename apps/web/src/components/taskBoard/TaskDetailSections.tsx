import type { TaskBoardHistoryEntry } from "@t3tools/contracts";
import { FileTextIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { MiddleTruncate } from "~/components/ui/middle-truncate";
import { Fold } from "./Fold";
import { PlainText, Section } from "./TaskDetailParts";
import { relativeTime, type TaskView } from "./taskBoard.logic";

// Markdown is a large module; load it only when a task with a description is opened.

const HISTORY_VERBS: Record<TaskBoardHistoryEntry["action"], string> = {
  created: "created this",
  claimed: "took this",
  released: "gave this back",
  updated: "updated this",
  blocked: "marked this blocked",
  completed: "completed this",
  reopened: "reopened this",
  imported: "imported this",
  progress: "reported progress",
};

export function TaskExtraSections(props: { readonly task: TaskView }) {
  const { task } = props;
  return (
    <>
      {task.completionSummary?.trim() ? (
        <Section title="Completion summary">
          <PlainText text={task.completionSummary} />
        </Section>
      ) : null}

      {task.verify?.trim() ? (
        <Section title="Verify with">
          <pre className="whitespace-pre-wrap rounded-md border border-border bg-muted/50 p-2 font-mono text-xs wrap-anywhere">
            {task.verify}
          </pre>
        </Section>
      ) : null}

      {task.startFiles && task.startFiles.length > 0 ? (
        <Section title="Start with these files">
          <ul className="flex flex-col gap-1">
            {task.startFiles.map((file) => (
              <li key={file} className="flex min-w-0 items-center gap-1.5 font-mono text-xs">
                <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <MiddleTruncate value={file} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {task.blockedBy && task.blockedBy.length > 0 ? (
        <Section title="Blocked by">
          <ul className="flex list-disc flex-col gap-1 pl-4 text-sm marker:text-muted-foreground">
            {task.blockedBy.map((item) => (
              <li key={item} className="wrap-anywhere">
                {item}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

export function ActivityFold(props: {
  readonly history: ReadonlyArray<TaskBoardHistoryEntry>;
  readonly now: number;
}) {
  const { history } = props;
  return (
    <Fold title={`Activity (${history.length})`}>
      {history.length === 0 ? (
        <p className="text-muted-foreground text-xs">No activity yet.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {history.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-0.5 border-border border-l-2 pl-3">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm">
                <span className="font-medium">{entry.actor}</span>
                <span className="text-muted-foreground">{HISTORY_VERBS[entry.action]}</span>
                {entry.agent?.model ? (
                  <Badge variant="secondary" size="sm">
                    {entry.agent.model}
                  </Badge>
                ) : null}
                <time
                  className="text-muted-foreground text-xs"
                  dateTime={new Date(entry.timestamp).toISOString()}
                >
                  {relativeTime(entry.timestamp, props.now)}
                </time>
              </div>
              {entry.note?.trim() ? <PlainText text={entry.note.trim()} /> : null}
            </li>
          ))}
        </ol>
      )}
    </Fold>
  );
}
