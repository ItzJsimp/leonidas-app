import type {
  CostEstimate,
  EnvironmentId,
  ProjectId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ProjectWorkGroup } from "@t3tools/shared/projectWork";
import { onlyProjectCards } from "@t3tools/shared/taskPresence";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";
import { LegendList } from "@legendapp/list/react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useVisibleInterval } from "~/hooks/useVisibleInterval";
import { cn } from "~/lib/utils";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { useRightPanelStore } from "~/rightPanelStore";
import {
  useChildThreadInputs,
  useThreadProjection,
  useThreadShellsForProjectRefs,
} from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardWorkspaceQuery } from "~/state/taskBoard";
import { useRefreshOnChange, useThreadCosts, type ThreadCosts } from "~/state/threadCosts";

import { AgentElapsed } from "../chat/AgentElapsed";
import { HELPER_STATE, HelperCard, HelperDot, HelperPullRequests } from "./HelperFacts";
import { usePlaceHelperBeside } from "./helperPane";
import {
  buildWork,
  WORK_GROUP_LABEL,
  workRows,
  type WorkHelper,
  type WorkItem,
  type WorkRow,
} from "./workTab.logic";
import { WorkCostSection } from "./WorkCostSection";

const REFRESH_MS = 5_000;
const COST_REFRESH_MS = 30_000;
const NO_SUBAGENTS: Parameters<typeof buildWork>[0]["subagents"] = [];
const CLOSED_AT_FIRST: ReadonlySet<ProjectWorkGroup> = new Set(["done"]);
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const TOUCH = "max-sm:min-h-11 pointer-coarse:min-h-11";

/** The way in to a card or a helper. */
const ROW =
  "flex min-h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-accent/50 motion-reduce:transition-none";
const CUE = <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />;

function HelperButton(props: {
  readonly helper: WorkHelper;
  readonly environmentId: EnvironmentId;
  readonly cost: CostEstimate | undefined;
  /** The helper stands for the whole item, so it takes the item's title and needs no dot. */
  readonly itemTitle?: string | undefined;
  readonly note?: string | null;
  readonly onOpen: (threadId: string) => void;
}) {
  const { helper, itemTitle } = props;
  return (
    <HelperCard
      environmentId={props.environmentId}
      helper={helper}
      cost={props.cost}
      notes={[props.note]}
    >
      <button
        type="button"
        aria-label={`Open ${helper.title}, ${HELPER_STATE[helper.state].label}`}
        onClick={() => props.onOpen(helper.threadId)}
        className={cn(ROW, TOUCH, FOCUS)}
      >
        {itemTitle === undefined ? <HelperDot state={helper.state} /> : null}
        <span className="line-clamp-2 min-w-0 flex-1 break-words">{itemTitle ?? helper.title}</span>
        {helper.timing && helper.state === "working" ? (
          <AgentElapsed agent={helper.timing} compact />
        ) : null}
        {CUE}
      </button>
    </HelperCard>
  );
}

function WorkItemRow(props: {
  readonly item: WorkItem;
  readonly environmentId: EnvironmentId;
  readonly costs: ThreadCosts;
  readonly onOpenCard: (id: string) => void;
  readonly onOpenChat: (threadId: string) => void;
  /** The request has one card, at the end of the chat beside this panel. */
  readonly onShowAsk: (threadId: string) => void;
}) {
  const { item, environmentId } = props;
  const only = item.helpers.length === 1 ? item.helpers[0] : undefined;
  const lone = only && (!item.isCard || only.title === item.title) ? only : undefined;
  return (
    <div className="pb-1.5 pl-7 pr-2">
      {lone ? null : (
        <Tooltip disabled={item.stoppingPoint === null}>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={() => props.onOpenCard(item.id)}
                className={cn(ROW, TOUCH, FOCUS)}
              />
            }
          >
            <span className="line-clamp-2 min-w-0 flex-1 break-words">{item.title}</span>
            {CUE}
          </TooltipTrigger>
          <TooltipPopup side="left">{item.stoppingPoint}</TooltipPopup>
        </Tooltip>
      )}
      {item.helpers.map((helper) => {
        const asks = helper.state === "approval" || helper.state === "question";
        const stopped = helper.state === "failed" || helper.state === "blocked";
        const inset = lone ? "pl-2" : "pl-7.5";
        return (
          <div key={helper.threadId}>
            <div className={lone ? undefined : "pl-4"}>
              <HelperButton
                helper={helper}
                environmentId={environmentId}
                cost={props.costs.costOf(helper.threadId)?.withHelpers}
                itemTitle={lone ? item.title : undefined}
                note={lone ? item.stoppingPoint : null}
                onOpen={props.onOpenChat}
              />
            </div>
            {stopped ? (
              <p
                className={cn(
                  inset,
                  "line-clamp-3 pr-7.5 text-xs break-words",
                  helper.state === "failed" ? "text-error-foreground" : "text-warning-foreground",
                )}
              >
                {helper.error ?? HELPER_STATE[helper.state].label}
              </p>
            ) : null}
            {visibleThreadPullRequests(helper.pullRequests).length > 0 ? (
              <div className={cn(inset, "flex flex-wrap gap-x-3 pb-1 text-xs")}>
                <HelperPullRequests
                  environmentId={environmentId}
                  pullRequests={helper.pullRequests}
                />
              </div>
            ) : null}
            {asks ? (
              <div className={inset}>
                <Button
                  size="sm"
                  variant="secondary"
                  className={TOUCH}
                  onClick={() => props.onShowAsk(helper.threadId)}
                >
                  {helper.state === "approval" ? "Show request" : "Show question"}
                </Button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The project's cards in six groups, with a way to each request that waits, and what it all cost. */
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
  const helpers = Object.values(groups).flatMap((items) => items.flatMap((item) => item.helpers));
  // The chat brings its own helpers. Named here: chats on a card that it did not start.
  const started = new Set(subagents.map((agent) => agent.childThreadId as string | null));
  const others = helpers.map((helper) => helper.threadId).filter((id) => !started.has(id));
  const costs = useThreadCosts(environmentId, [
    threadRef.threadId,
    ...([...new Set(others)].toSorted() as ThreadId[]),
  ]);
  const working = helpers.filter((helper) => helper.state === "working").length;
  useVisibleInterval(costs.refresh, COST_REFRESH_MS, working > 0);
  useRefreshOnChange(costs.refresh, working);

  const toggle = (group: ProjectWorkGroup) =>
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  const openCard = (id: string) => void navigate({ to: "/tasks", search: { task: id } });
  const placeHelperBeside = usePlaceHelperBeside();
  const openChat = (id: string) => {
    const threadId = id as ThreadId;
    placeHelperBeside(scopeThreadRef(environmentId, threadId));
    void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  };
  const coversChat = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const showAsk = (threadId: string) => {
    const card = document.querySelector(`[data-helper-ask="${CSS.escape(threadId)}"]`);
    if (card === null) return openChat(threadId);
    if (coversChat) useRightPanelStore.getState().close(threadRef);
    card.scrollIntoView({ block: "center" });
  };

  const renderRow = ({ item: row }: { readonly item: WorkRow }) =>
    row.kind === "item" ? (
      <WorkItemRow
        item={row.item}
        environmentId={environmentId}
        costs={costs}
        onOpenCard={openCard}
        onOpenChat={openChat}
        onShowAsk={showAsk}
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
          {row.open ? null : (
            <span className="font-normal text-muted-foreground tabular-nums">{row.count}</span>
          )}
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
          estimatedItemSize={40}
          drawDistance={400}
          className="min-h-0 flex-1 overflow-x-hidden overscroll-y-contain py-2"
        />
      ) : board.data === null && !board.error ? (
        <div aria-label="Loading work" className="flex flex-1 flex-col gap-5.5 px-9 py-12">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-4 w-3/5 animate-skeleton rounded bg-muted" />
          ))}
        </div>
      ) : board.error ? (
        <div className="flex-1" />
      ) : (
        <Empty size="compact" className="flex-1">
          <EmptyHeader>
            <EmptyTitle>No work yet</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
      <WorkCostSection
        costs={costs}
        chatId={threadRef.threadId}
        helpers={helpers}
        onOpen={openChat}
      />
    </section>
  );
}
