import type { EnvironmentId, ProjectId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ProjectWorkGroup } from "@t3tools/shared/projectWork";
import { onlyProjectCards } from "@t3tools/shared/taskPresence";
import { LegendList } from "@legendapp/list/react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useVisibleInterval } from "~/hooks/useVisibleInterval";
import { cn } from "~/lib/utils";
import {
  useChildThreadInputs,
  useThreadProjection,
  useThreadShellsForProjectRefs,
} from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardWorkspaceQuery } from "~/state/taskBoard";

import { AgentElapsed } from "../chat/AgentElapsed";
import { HelperAsk } from "./HelperAsk";
import {
  buildWork,
  WORK_GROUP_LABEL,
  workRows,
  type WorkHelper,
  type WorkItem,
  type WorkRow,
} from "./workTab.logic";

const REFRESH_MS = 5_000;
const NO_SUBAGENTS: Parameters<typeof buildWork>[0]["subagents"] = [];
const CLOSED_AT_FIRST: ReadonlySet<ProjectWorkGroup> = new Set(["done"]);
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const TOUCH = "max-sm:min-h-11 pointer-coarse:min-h-11";

const HELPER_STATE: Record<WorkHelper["state"], { readonly dot: string; readonly label: string }> =
  {
    approval: { dot: "bg-warning", label: "Needs your approval" },
    question: { dot: "bg-warning", label: "Has a question" },
    failed: { dot: "bg-destructive", label: "Failed" },
    blocked: { dot: "bg-warning", label: "Blocked" },
    working: { dot: "bg-state", label: "Working" },
    idle: { dot: "bg-muted-foreground/50", label: "Not running" },
  };

function HelperLine(props: {
  readonly helper: WorkHelper;
  /** A lone helper usually has the card's own title, so its model names it. */
  readonly showTitle: boolean;
  readonly onOpen: (threadId: string) => void;
}) {
  const { helper } = props;
  const state = HELPER_STATE[helper.state];
  return (
    <button
      type="button"
      aria-label={`Open ${helper.title}, ${state.label}`}
      onClick={() => props.onOpen(helper.threadId)}
      className={cn(
        "-mx-2 flex min-h-7 w-[calc(100%+1rem)] min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground",
        TOUCH,
        FOCUS,
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", state.dot)} />
      <span className="min-w-0 flex-1 truncate">
        {props.showTitle || helper.model === "" ? helper.title : helper.model}
      </span>
      {props.showTitle && helper.model !== "" ? (
        <span className="max-w-[45%] shrink-0 truncate">{helper.model}</span>
      ) : null}
      {helper.timing ? <AgentElapsed agent={helper.timing} compact /> : null}
    </button>
  );
}

function WorkItemRow(props: {
  readonly item: WorkItem;
  readonly environmentId: EnvironmentId;
  readonly onOpenCard: (id: string) => void;
  readonly onOpenChat: (threadId: string) => void;
}) {
  const { item, environmentId } = props;
  const first = item.helpers[0];
  return (
    <div className="pb-3 pl-9 pr-4">
      <button
        type="button"
        onClick={() =>
          item.isCard ? props.onOpenCard(item.id) : first && props.onOpenChat(first.threadId)
        }
        className={cn(
          "-mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-md px-2 py-1 text-left transition-colors hover:bg-accent/50",
          TOUCH,
          FOCUS,
        )}
      >
        <span className="line-clamp-2 break-words text-sm font-medium">{item.title}</span>
        {item.stoppingPoint ? (
          <span className="line-clamp-2 break-words text-xs text-muted-foreground">
            {item.stoppingPoint}
          </span>
        ) : null}
      </button>
      {item.helpers.map((helper) => (
        <div key={helper.threadId}>
          <HelperLine
            helper={helper}
            showTitle={item.isCard && (item.helpers.length > 1 || helper.title !== item.title)}
            onOpen={props.onOpenChat}
          />
          {helper.error ? (
            <p
              className={cn(
                "mb-1 line-clamp-3 break-words text-xs",
                helper.state === "failed" ? "text-error-foreground" : "text-warning-foreground",
              )}
            >
              {helper.error}
            </p>
          ) : null}
          {helper.state === "approval" || helper.state === "question" ? (
            <HelperAsk
              className="mt-1"
              environmentId={environmentId}
              threadId={helper.threadId as ThreadId}
              title={helper.title}
              ask={helper.state}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** The project's cards in six groups, and an answer in place for every helper that waits. */
export function WorkTab(props: {
  readonly threadRef: ScopedThreadRef;
  readonly projectId: ProjectId;
}) {
  const { threadRef, projectId } = props;
  const { environmentId } = threadRef;
  const navigate = useNavigate();
  const [closed, setClosed] = useState(CLOSED_AT_FIRST);

  const isPrimary = usePrimaryEnvironmentId() === environmentId;
  const workspace = useActiveAiosWorkspace();
  const board = useEnvironmentQuery(
    !isPrimary || workspace.scopeReady
      ? taskBoardWorkspaceQuery({
          environmentId,
          input: { ...(isPrimary ? workspace.scope : {}), projectId },
        })
      : null,
  );
  useVisibleInterval(board.refresh, REFRESH_MS, true);

  const subagents = useThreadProjection(threadRef)?.projection.subagents ?? NO_SUBAGENTS;
  const asking = useChildThreadInputs(threadRef);
  const shells = useThreadShellsForProjectRefs([scopeProjectRef(environmentId, projectId)]);
  const groups = buildWork({
    projectChatId: threadRef.threadId,
    // An older server ignores the filter and sends the full board.
    cards: board.data ? onlyProjectCards(board.data, projectId).tasks : [],
    subagents,
    asking,
    shells,
  });
  const rows = workRows(groups, closed);

  const toggle = (group: ProjectWorkGroup) =>
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  const openCard = (id: string) => void navigate({ to: "/tasks", search: { task: id } });
  const openChat = (threadId: string) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId, threadId: threadId as ThreadId },
    });

  const renderRow = ({ item: row }: { readonly item: WorkRow }) =>
    row.kind === "item" ? (
      <WorkItemRow
        item={row.item}
        environmentId={environmentId}
        onOpenCard={openCard}
        onOpenChat={openChat}
      />
    ) : (
      <h3>
        <button
          type="button"
          aria-expanded={row.open}
          onClick={() => toggle(row.id)}
          className={cn(
            "flex h-8 w-full cursor-pointer items-center gap-1.5 px-4 text-left font-sans text-xs font-semibold",
            TOUCH,
            FOCUS,
          )}
        >
          <ChevronRightIcon
            aria-hidden
            className={cn("size-3.5 text-muted-foreground", row.open && "rotate-90")}
          />
          {WORK_GROUP_LABEL[row.id]}
          <span className="font-normal text-muted-foreground tabular-nums">{row.count}</span>
        </button>
      </h3>
    );

  const waiting = groups.waitingOnYou.length;
  return (
    <section aria-label="Work" className="flex h-full min-h-0 flex-col">
      <p role="status" className="sr-only">
        {waiting === 0 ? "Nothing waits on you" : `${waiting} waiting on you`}
      </p>
      {board.error ? (
        <div className="flex items-center gap-3 border-b border-border px-4 py-2 text-xs">
          <span className="min-w-0 flex-1 text-error-foreground">
            The task cards could not be read.
          </span>
          <Button size="sm" variant="outline" className={TOUCH} onClick={board.refresh}>
            Try again
          </Button>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <LegendList
          data={rows}
          keyExtractor={(row) => `${row.kind}:${row.id}`}
          getItemType={(row) => row.kind}
          renderItem={renderRow}
          estimatedItemSize={72}
          drawDistance={400}
          className="min-h-0 flex-1 overflow-x-hidden overscroll-y-contain py-2"
        />
      ) : board.data === null && !board.error ? (
        <div aria-label="Loading work" className="flex flex-col gap-4 px-9 py-5">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex flex-col gap-2">
              <div className="h-4 w-3/5 animate-skeleton rounded bg-muted" />
              <div className="h-3 w-4/5 animate-skeleton rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : board.error ? null : (
        <Empty size="compact">
          <EmptyHeader>
            <EmptyTitle>No work yet</EmptyTitle>
            <EmptyDescription>
              Ask for something in this chat. The work and its helpers show up here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </section>
  );
}
