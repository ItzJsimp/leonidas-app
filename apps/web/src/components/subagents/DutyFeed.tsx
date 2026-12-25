import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { XIcon } from "lucide-react";

import { useDutiesStatus } from "~/components/taskBoard/dutyRuns";
import { LiveRunStrip } from "~/components/taskBoard/LiveRun";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { dutiesRemoveLesson } from "~/state/duties";
import { eventFeedLive } from "~/state/eventFeed";
import { useEnvironmentQuery } from "~/state/query";
import { buildThreadRouteParams } from "~/threadRoutes";
import { formatRelativeTimeLabel } from "~/timestampFormat";
import { useAtomCommand } from "~/state/use-atom-command";
import { dutyFeed } from "./dutyFeed.logic";

const PAST_SHOWN = 8;

/** One agent's live feed: the card it works on now with its latest step, then its past Duty runs. */
export function DutyFeed(props: {
  readonly environmentId: EnvironmentId;
  readonly agentId: string;
}) {
  const navigate = useNavigate();
  const status = useDutiesStatus();
  const workspace = useActiveAiosWorkspace();
  const feedQuery = useEnvironmentQuery(
    workspace.environmentId && workspace.scopeReady
      ? eventFeedLive({ environmentId: workspace.environmentId, input: workspace.scope })
      : null,
  );
  const removeLesson = useAtomCommand(dutiesRemoveLesson);
  // Newest first, so a lesson from the last run is at the top.
  const lessons = (
    status.data?.lessons?.find((item) => item.agentId === props.agentId)?.lines ?? []
  ).toReversed();
  const feed = dutyFeed(status.data, feedQuery.data?.events ?? [], props.agentId, PAST_SHOWN);
  const open = (threadId: string) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(props.environmentId, ThreadId.make(threadId))),
    });

  return (
    <section
      aria-label="Live feed"
      className="flex flex-col gap-2 rounded-lg border border-border px-3 py-3"
    >
      <h4 className="text-sm font-medium">Live feed</h4>
      {feed.current.length === 0 && feed.past.length === 0 ? (
        <p className="text-sm text-muted-foreground">No runs yet.</p>
      ) : null}
      {feed.current.map((run) => (
        <button
          key={run.threadId}
          type="button"
          className="flex min-w-0 flex-col gap-1 text-left"
          onClick={() => open(run.threadId)}
        >
          <span className="truncate text-sm">{run.taskId}</span>
          <LiveRunStrip run={run} />
        </button>
      ))}
      {feed.past.length > 0 ? (
        <ol className="flex flex-col gap-1">
          {feed.past.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left text-sm hover:bg-accent"
                onClick={() => open(item.threadId)}
              >
                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                {item.failed ? (
                  <Badge variant="outline" size="sm">
                    Failed
                  </Badge>
                ) : null}
                <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.ts}>
                  {formatRelativeTimeLabel(item.ts)}
                </time>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {lessons.length > 0 ? (
        <>
          <h4 className="mt-1 border-t border-border pt-3 text-sm font-medium">Lessons</h4>
          <ul aria-label="Lessons" className="flex flex-col gap-1">
            {lessons.map((lesson) => (
              <li key={lesson} className="flex items-center gap-2 px-1 text-sm">
                <span className="min-w-0 flex-1 wrap-break-word">{lesson}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="max-sm:size-11"
                  aria-label={`Delete lesson: ${lesson}`}
                  onClick={() =>
                    void removeLesson({
                      environmentId: props.environmentId,
                      input: { agentId: props.agentId, lesson },
                    }).then(status.refresh)
                  }
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
