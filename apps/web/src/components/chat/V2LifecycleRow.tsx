import { ThreadHoverCardPopup } from "../ThreadHoverCard";
import { resolveModelSwitchChange } from "@t3tools/client-runtime/handoff";
import { AgentElapsed } from "./AgentElapsed";
import { projectedSubagentsToRuntime } from "@t3tools/client-runtime/state/subagentRuntime";
import type { ReactNode } from "react";
import { useThreadShell, useProject } from "../../state/entities";
import { SubagentTooltipContent } from "./SubagentTooltipContent";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { environmentThreadDetails } from "../../state/threads";
import { MiddleTruncate } from "../ui/middle-truncate";
import * as DateTime from "effect/DateTime";
import { WorkLogRow } from "./WorkLog";
import {
  resolveEffort,
  resolveHandoffEndpoints,
  type HandoffEndpoint as HandoffEndpointData,
  type HandoffTimelineRun,
} from "@t3tools/client-runtime/handoff";
import { Fragment } from "react";
import {
  formatSubagentDisplayTitle,
  resolveSubagentDriverKind,
} from "@t3tools/client-runtime/state/subagent-display";
import {
  ProviderDriverKind,
  type ModelSelection,
  type OrchestrationV2ModelSwitch,
  type OrchestrationV2Notification,
  type OrchestrationV2TurnItem,
  type OrchestrationV2Subagent,
  type ProviderInstanceId,
  type ServerProvider,
  type ThreadId,
  type EnvironmentId,
  type NodeId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  BotIcon,
  ChevronRightIcon,
  ArrowRightLeftIcon,
  ArrowRightIcon,
  GitForkIcon,
  MessageSquareIcon,
  MinusIcon,
  XIcon,
} from "lucide-react";

import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { getProviderInstanceEntry } from "../../providerInstances";
import { formatShortTimestamp } from "../../timestampFormat";
import { getTriggerDisplayModelName } from "./providerIconUtils";
import { ProviderInstanceIcon, providerTextColor } from "./ProviderInstanceIcon";
import { cn } from "~/lib/utils";
import { TimelineSystemDivider } from "./TimelineSystemDivider";
import { Button, InlineButton } from "../ui/button";
import { T3Wordmark } from "../T3Wordmark";
import { HandoffSessionCard } from "./HandoffSessionCard";
import { compactionReceiptDetail, handoffStrategyLabel } from "./contextReceipt";
import { HelperRowExtras } from "../projectChat/HelperRowExtras";
import { useHelperAsk, useIsProjectChat } from "../projectChat/useProjectChat";
import { costText } from "../projectChat/helperCost.logic";
import { useRefreshOnChange, useThreadCosts } from "../../state/threadCosts";
import { helperModelLine } from "./HelperModel.logic";

const LIFECYCLE_TYPES = new Set<OrchestrationV2TurnItem["type"]>([
  "run_interrupt_request",
  "run_interrupt_result",
  "compaction",
  "handoff",
  "fork",
  "subagent",
  "thread_created",
]);

export function isV2LifecycleItem(item: OrchestrationV2TurnItem): boolean {
  return LIFECYCLE_TYPES.has(item.type);
}

export type { HandoffTimelineRun } from "@t3tools/client-runtime/handoff";

export function V2LifecycleRow(props: {
  readonly item: OrchestrationV2TurnItem;
  readonly environmentId: EnvironmentId;
  readonly resourceSummary?: boolean | undefined;
  readonly createdAt: string;
  readonly timestampFormat: TimestampFormat;
  readonly providerStatuses: ReadonlyArray<ServerProvider>;
  readonly runs: ReadonlyArray<HandoffTimelineRun>;
  readonly onOpenThread: (threadId: ThreadId) => void;
}) {
  const { item } = props;
  if (item.type === "run_interrupt_request") {
    return (
      <div className="flex justify-end px-1 py-1" data-v2-item-type={item.type}>
        <div className="flex max-w-[80%] items-center gap-2 text-xs text-destructive">
          <span aria-hidden="true" className="font-mono">
            ■
          </span>
          <span className="font-medium">Interrupt requested</span>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="font-medium">{item.message}</span>
          <span className="text-3xs text-muted-foreground">
            {formatShortTimestamp(props.createdAt, props.timestampFormat)}
          </span>
        </div>
      </div>
    );
  }
  if (item.type === "run_interrupt_result") {
    return (
      <TimelineSystemDivider
        label="Reply stopped"
        detail={item.message}
        tone="danger"
        icon={XIcon}
      />
    );
  }
  if (item.type === "compaction") {
    const tokenDetail = compactionReceiptDetail(item.beforeTokenCount, item.afterTokenCount);
    const label =
      item.status === "failed"
        ? "Could not shorten the history"
        : item.status === "cancelled" || item.status === "interrupted"
          ? "Shortening the history stopped"
          : item.status === "pending" || item.status === "running" || item.status === "waiting"
            ? "Shortening the history"
            : "History shortened";
    return (
      <TimelineSystemDivider
        label={label}
        detail={[tokenDetail, item.summary].filter(Boolean).join(" · ") || null}
        icon={MinusIcon}
      />
    );
  }
  if (item.type === "handoff" && item.strategy === "agent_brief") {
    return <HandoffSessionCard item={item} createdAt={props.createdAt} />;
  }
  if (item.type === "handoff") {
    const { from: fromEndpoints, to } = resolveHandoffEndpoints(item, props.runs);
    const previewCard = item.summary ? (
      <HandoffPreviewCard
        item={item}
        fromEndpoints={fromEndpoints}
        toModel={to.model}
        toSelection={to.selection}
        providerStatuses={props.providerStatuses}
      />
    ) : null;
    return (
      <TimelineSystemDivider
        label="Chat moved to another AI account"
        icon={ArrowRightLeftIcon}
        showDetailSeparator={false}
        tone={item.status === "failed" ? "danger" : "neutral"}
        actionLabel={item.summary ? "Read the summary that moved with the chat" : undefined}
        previewCard={previewCard}
        detail={
          <span className="inline-flex min-w-0 flex-wrap items-center justify-center gap-1.5">
            {fromEndpoints.map((endpoint, index) => (
              <Fragment key={`${endpoint.instanceId}:${endpoint.model ?? ""}`}>
                {index > 0 ? (
                  <span aria-hidden="true" className="-ml-1">
                    ,
                  </span>
                ) : null}
                <HandoffEndpoint
                  providers={props.providerStatuses}
                  instanceId={endpoint.instanceId}
                  model={endpoint.model}
                  selection={endpoint.selection}
                />
              </Fragment>
            ))}
            {fromEndpoints.length > 0 ? (
              <ArrowRightIcon aria-hidden="true" className="size-3 shrink-0" />
            ) : null}
            <HandoffEndpoint
              providers={props.providerStatuses}
              instanceId={item.toProviderInstanceId}
              model={to.model}
              selection={to.selection}
            />
            <span className="text-muted-foreground/70">
              · {handoffStrategyLabel(item.strategy)}
            </span>
          </span>
        }
      />
    );
  }
  if (item.type === "fork") {
    const relatedThreadId = item.source.type === "run" ? item.source.threadId : item.targetThreadId;
    return (
      <TimelineSystemDivider
        label={item.source.type === "run" ? "Copied from original chat" : "Copied chat"}
        icon={GitForkIcon}
        actionLabel={item.source.type === "run" ? "Open original chat" : "Open copied chat"}
        onAction={() => props.onOpenThread(relatedThreadId)}
      />
    );
  }
  if (item.type === "thread_created") {
    if (props.resourceSummary) {
      return (
        <div
          data-v2-item-type={item.type}
          className="flex min-w-0 items-center gap-3 rounded-lg border border-border/60 p-3"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted/60">
            <MessageSquareIcon className="size-4 text-secondary-label" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {item.title ?? "New chat"}
          </span>
          <Button
            size="xs"
            variant="outline"
            aria-label={`Open ${item.title ?? "new chat"}`}
            onClick={() => props.onOpenThread(item.targetThreadId)}
          >
            Open chat
          </Button>
        </div>
      );
    }
    return (
      <WorkLogRow
        data-v2-item-type={item.type}
        icon={<T3Wordmark className="size-4 text-icon-muted" aria-hidden />}
        label={<>New chat{item.title ? ` · ${item.title}` : ""}</>}
        trailing={
          <InlineButton
            aria-label={`Open ${item.title ?? "new chat"}`}
            onClick={() => props.onOpenThread(item.targetThreadId)}
          >
            Open chat
          </InlineButton>
        }
      />
    );
  }
  if (item.type === "subagent") {
    return (
      <SubagentTimelineLink
        parentRef={scopeThreadRef(props.environmentId, item.threadId)}
        subagentId={item.subagentId}
        providerInstanceId={item.providerInstanceId}
        origin={item.origin}
        status={item.status}
        driver={item.driver}
        model={item.model}
        provider={props.providerStatuses.find(
          (provider) => provider.instanceId === item.providerInstanceId,
        )}
        providers={props.providerStatuses}
        title={formatSubagentDisplayTitle(item.title ?? "Helper")}
        result={item.result}
        progress={item.progress}
        startedAt={item.startedAt}
        completedAt={item.completedAt}
        threadId={item.childThreadId}
        onOpenThread={props.onOpenThread}
      />
    );
  }
  return null;
}

/**
 * In-flight states all present as Working, the way the agents fleet view did:
 * detail belongs in the activity line, and a waiting or queued subagent is
 * still the fleet doing its job. Only settled states differentiate. Idle reads
 * as settled rather than in progress, since a resting child looks done unless
 * resumed.
 */
const STATUS_VISUALS: Record<
  OrchestrationV2TurnItem["status"],
  { dotClass: string; label: string }
> = {
  pending: { dotClass: "bg-info", label: "Waiting" },
  running: { dotClass: "bg-info", label: "Running" },
  waiting: { dotClass: "bg-info", label: "Waiting" },
  idle: { dotClass: "bg-muted-foreground/50", label: "Paused · can restart" },
  completed: { dotClass: "bg-success", label: "Completed" },
  failed: { dotClass: "bg-destructive", label: "Failed" },
  cancelled: { dotClass: "bg-muted-foreground/60", label: "Stopped" },
  interrupted: { dotClass: "bg-muted-foreground/60", label: "Stopped" },
};

function subagentStatusVisual(status: OrchestrationV2TurnItem["status"]) {
  return STATUS_VISUALS[status];
}

const SETTLED_SUBAGENT_STATUSES = new Set<OrchestrationV2TurnItem["status"]>([
  "completed",
  "failed",
  "cancelled",
  "interrupted",
]);

/** The server's placeholder when a child ends without output; the status dot already says it. */
const GENERIC_CHILD_END = /^Child task ended with status\b/i;

/** One line of a markdown result: drop list bullets, code ticks, and link targets. */
function plainDetail(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`/g, "")
    .replace(/^[ \t]*[-*][ \t]+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isoOrNull(value: DateTime.Utc | null | undefined): string | null {
  return value ? DateTime.formatIso(value) : null;
}

export function SubagentElapsed({ agent }: { agent: Parameters<typeof AgentElapsed>[0]["agent"] }) {
  return <AgentElapsed agent={agent} />;
}

/** Round provider tile with the agents panel's status dot; rings let a header stack overlap. */
export function SubagentAvatar({
  driver,
  provider,
  model,
  providerInstanceId,
  providers,
  status,
  asking = false,
  className,
}: {
  driver?: ProviderDriverKind | undefined;
  provider?: ServerProvider | undefined;
  model?: string | null | undefined;
  providerInstanceId?: ProviderInstanceId | undefined;
  providers?: ReadonlyArray<ServerProvider> | undefined;
  /** Omitted inside an overlapped stack, where a covered dot would only add noise. */
  status?: OrchestrationV2TurnItem["status"] | undefined;
  /** The helper waits for the user's answer, so its dot asks for attention. */
  asking?: boolean;
  className?: string;
}) {
  const resolvedDriver = resolveSubagentDriverKind({
    driver,
    provider,
    model,
    providerInstanceId,
    providers,
  });
  const resolvedProvider =
    provider ??
    (providerInstanceId && providers
      ? providers.find((p) => p.instanceId === providerInstanceId)
      : undefined);

  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border/70 bg-muted ring-2 ring-background",
        className,
      )}
    >
      {resolvedDriver ? (
        <ProviderInstanceIcon
          driverKind={resolvedDriver}
          displayName={resolvedProvider?.displayName ?? resolvedDriver}
          acpRegistryIconUrl={resolvedProvider?.iconUrl}
          className="z-auto"
          iconClassName="size-3.5"
        />
      ) : (
        <BotIcon className="size-3.5 text-muted-foreground" />
      )}
      {status ? (
        <span
          className={cn(
            "absolute -right-px -bottom-px size-2 rounded-full ring-2 ring-background",
            asking ? "bg-warning" : subagentStatusVisual(status).dotClass,
          )}
        />
      ) : null}
    </span>
  );
}

/** The status a notification reported, frozen at the time it arrived. */
const NOTIFICATION_OUTCOME_STATUS: Record<
  OrchestrationV2Notification["outcome"],
  OrchestrationV2TurnItem["status"] | null
> = {
  completed: "completed",
  failed: "failed",
  cancelled: "cancelled",
  updated: null,
  unknown: null,
};

const NOTIFICATION_OUTCOME_LABEL: Record<OrchestrationV2Notification["outcome"], string> = {
  completed: "Finished",
  failed: "Failed",
  cancelled: "Stopped",
  updated: "Updated",
  unknown: "Finished",
};

/** A notification about one subagent, drawn as that subagent's card. Renders `fallback` when the parent has no record of it. */
export function SubagentNotificationLink(props: {
  readonly parentRef: ScopedThreadRef;
  readonly childThreadId: ThreadId;
  readonly outcome: OrchestrationV2Notification["outcome"];
  readonly createdAt: string;
  readonly timestampFormat: TimestampFormat;
  readonly providerStatuses: ReadonlyArray<ServerProvider>;
  readonly onOpenThread: (threadId: ThreadId) => void;
  readonly fallback: ReactNode;
}) {
  const agent = useAtomValue(
    environmentThreadDetails.threadAtom(props.parentRef),
    (thread) =>
      thread?.projection.subagents.find((agent) => agent.childThreadId === props.childThreadId) ??
      null,
  );
  if (agent === null) return props.fallback;
  return (
    <SubagentTimelineLink
      parentRef={props.parentRef}
      subagentId={agent.id}
      providerInstanceId={agent.providerInstanceId}
      origin={agent.origin}
      status={agent.status}
      driver={agent.driver}
      model={agent.model}
      provider={props.providerStatuses.find(
        (provider) => provider.instanceId === agent.providerInstanceId,
      )}
      providers={props.providerStatuses}
      title={formatSubagentDisplayTitle(agent.title ?? "Helper")}
      result={agent.result}
      progress={agent.progress}
      startedAt={agent.startedAt}
      completedAt={agent.completedAt}
      threadId={props.childThreadId}
      onOpenThread={props.onOpenThread}
      event={{
        status: NOTIFICATION_OUTCOME_STATUS[props.outcome],
        label: NOTIFICATION_OUTCOME_LABEL[props.outcome],
        timestamp: formatShortTimestamp(props.createdAt, props.timestampFormat),
      }}
    />
  );
}

function SubagentTimelineLink(props: {
  readonly parentRef: ScopedThreadRef;
  readonly subagentId: NodeId;
  readonly providerInstanceId: ProviderInstanceId;
  readonly origin: OrchestrationV2Subagent["origin"];
  readonly driver: ProviderDriverKind;
  readonly provider: ServerProvider | undefined;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly title: string;
  readonly result: string | null;
  readonly progress: string | undefined;
  readonly status: OrchestrationV2TurnItem["status"];
  readonly startedAt: DateTime.Utc | null;
  readonly completedAt: DateTime.Utc | null;
  readonly threadId: ThreadId | null;
  readonly onOpenThread: (threadId: ThreadId) => void;
  readonly model?: string | null | undefined;
  /** Draws a past event about the subagent: its status then, and when it happened instead of elapsed time. */
  readonly event?: {
    readonly status: OrchestrationV2TurnItem["status"] | null;
    readonly label: string;
    readonly timestamp: string;
  };
}) {
  const agent = useAtomValue(
    environmentThreadDetails.threadAtom(props.parentRef),
    (thread) => thread?.projection.subagents.find((agent) => agent.id === props.subagentId) ?? null,
  );
  const threadId = props.threadId;
  // The row of a past event is history: only the live row carries the brief and the request.
  const inProjectChat = useIsProjectChat(props.parentRef) && props.event === undefined;
  const ask = useHelperAsk(inProjectChat ? props.parentRef : null, threadId);
  // The record often names only the model; the helper's own chat also holds the effort.
  const child = useThreadShell(
    inProjectChat && threadId !== null
      ? scopeThreadRef(props.parentRef.environmentId, threadId)
      : null,
  );
  const modelSelection = agent?.modelSelection ?? child?.modelSelection;
  const liveStatus = agent?.status ?? props.status;
  // Every row of this chat names the same chat, so they share one request.
  const costs = useThreadCosts(
    props.parentRef.environmentId,
    inProjectChat ? [props.parentRef.threadId] : [],
  );
  useRefreshOnChange(costs.refresh, SETTLED_SUBAGENT_STATUSES.has(liveStatus));
  const status = props.event ? props.event.status : liveStatus;
  const statusLabel =
    props.event?.label ??
    (ask === "approval"
      ? "Needs your approval"
      : ask === "question"
        ? "Has a question"
        : subagentStatusVisual(liveStatus).label);
  const result = (agent?.result ?? props.result)?.trim();
  const progress = (agent?.progress ?? props.progress)?.trim();
  const settled = SETTLED_SUBAGENT_STATUSES.has(status ?? liveStatus);
  const rawDetail = settled ? result || progress : progress || result;
  const detail =
    rawDetail && !GENERIC_CHILD_END.test(rawDetail) ? plainDetail(rawDetail) || null : null;
  const failed = status === "failed";
  const timing = {
    status: liveStatus,
    startedAt: isoOrNull(agent?.startedAt ?? props.startedAt),
    completedAt: isoOrNull(agent?.completedAt ?? props.completedAt),
  };
  const content = (
    <>
      <SubagentAvatar
        driver={agent?.driver ?? props.driver}
        provider={props.provider}
        model={agent?.model ?? props.model}
        providerInstanceId={agent?.providerInstanceId ?? props.providerInstanceId}
        providers={props.providers}
        status={status ?? undefined}
        asking={ask !== null}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-foreground">
            {props.title}
          </span>
          {detail !== null && (props.event !== undefined || status !== "completed") ? (
            <span
              className={cn(
                "shrink-0 text-3xs",
                failed ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {statusLabel}
            </span>
          ) : null}
        </span>
        <span
          className={cn(
            "block text-2xs leading-relaxed",
            failed ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {detail === null ? (
            statusLabel
          ) : detail.includes("/") && !detail.includes(" ") ? (
            <MiddleTruncate value={detail} showTitle={false} className="flex" />
          ) : (
            <span className="block truncate">{detail}</span>
          )}
        </span>
        {inProjectChat ? (
          <>
            <span className="block truncate text-2xs text-muted-foreground tabular-nums">
              {[
                modelSelection ? helperModelLine(modelSelection) : null,
                costText(costs.costOf(threadId)?.withHelpers),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {agent?.routingReason ? (
              <span className="line-clamp-2 text-2xs text-muted-foreground">
                Why this model: {agent.routingReason}
              </span>
            ) : null}
          </>
        ) : agent?.routingReason ? (
          <span className="block text-2xs text-muted-foreground">
            Chose {agent.model} on {props.provider?.displayName ?? agent.providerInstanceId}:{" "}
            {agent.routingReason}.
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {props.event ? props.event.timestamp : <SubagentElapsed agent={timing} />}
      </span>
      {threadId !== null ? (
        <ChevronRightIcon
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover/subagent:text-foreground"
        />
      ) : null}
    </>
  );
  const className =
    "group/subagent flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left";
  const row = (
    <Tooltip>
      <TooltipTrigger
        delay={200}
        render={
          threadId === null ? (
            <div data-v2-item-type="subagent" aria-description={statusLabel} className={className}>
              {content}
            </div>
          ) : (
            <button
              type="button"
              data-v2-item-type="subagent"
              aria-label={`Open ${props.title}`}
              aria-description={statusLabel}
              onClick={() => props.onOpenThread(threadId)}
              className={cn(
                className,
                "cursor-pointer transition-colors hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
              )}
            >
              {content}
            </button>
          )
        }
      />
      <ThreadHoverCardPopup>
        <SubagentTimelineTooltip
          {...props}
          elapsed={agent ? <AgentElapsed agent={projectedSubagentsToRuntime([agent])[0]!} /> : null}
          model={agent?.model ?? null}
          modelSelection={agent?.modelSelection}
          status={liveStatus}
          result={agent?.result ?? props.result}
          progress={agent?.progress ?? props.progress}
        />
      </ThreadHoverCardPopup>
    </Tooltip>
  );
  if (!inProjectChat) return row;
  return (
    <HelperRowExtras
      environmentId={props.parentRef.environmentId}
      threadId={threadId}
      title={props.title}
      brief={agent?.prompt ?? ""}
      ask={ask}
    >
      {row}
    </HelperRowExtras>
  );
}

function SubagentTimelineTooltip(
  props: Parameters<typeof SubagentTimelineLink>[0] & {
    model: string | null;
    modelSelection: OrchestrationV2Subagent["modelSelection"];
    elapsed: ReactNode;
  },
) {
  const environmentId = props.parentRef.environmentId;
  const parent = useThreadShell(props.parentRef)?.source;
  const child = useThreadShell(
    props.threadId ? scopeThreadRef(environmentId, props.threadId) : null,
  )?.source;
  const parentProject = useProject(
    parent ? scopeProjectRef(environmentId, parent.projectId) : null,
  );
  const childProject = useProject(child ? scopeProjectRef(environmentId, child.projectId) : null);
  return (
    <SubagentTooltipContent
      title={formatSubagentDisplayTitle(child?.title ?? props.title)}
      model={props.model}
      providerInstanceId={props.providerInstanceId}
      origin={props.origin}
      modelSelection={props.modelSelection}
      provider={props.provider}
      providers={props.providers}
      driver={props.driver}
      elapsed={props.elapsed}
      status={props.status}
      result={props.result}
      progress={props.progress}
      parentThread={parent}
      childThread={child}
      parentProject={parentProject ?? undefined}
      childProject={childProject ?? undefined}
    />
  );
}

function HandoffPreviewCard(props: {
  readonly item: Extract<OrchestrationV2TurnItem, { type: "handoff" }>;
  readonly fromEndpoints: ReadonlyArray<HandoffEndpointData>;
  readonly toModel?: string | undefined;
  readonly toSelection?: ModelSelection | undefined;
  readonly providerStatuses: ReadonlyArray<ServerProvider>;
}) {
  const { item, fromEndpoints, toModel, toSelection, providerStatuses } = props;
  return (
    <div className="flex max-w-full flex-col gap-2.5 text-left text-xs text-foreground">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <ArrowRightLeftIcon className="size-3.5 text-accent" />
          <span>Chat moved to another AI account</span>
          {item.strategy ? (
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
              {item.strategy}
            </span>
          ) : null}
        </div>
        {item.status ? (
          <span
            className={cn(
              "rounded px-1.5 py-0.5 text-2xs font-medium uppercase tracking-wider",
              item.status === "failed"
                ? "bg-destructive/15 text-destructive"
                : "bg-success/15 text-success",
            )}
          >
            {item.status}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
        <span className="font-medium text-foreground">Transfer:</span>
        {fromEndpoints.map((endpoint, index) => (
          <Fragment key={`${endpoint.instanceId}:${endpoint.model ?? ""}`}>
            {index > 0 ? (
              <span aria-hidden="true" className="-ml-1">
                ,
              </span>
            ) : null}
            <HandoffEndpoint
              providers={providerStatuses}
              instanceId={endpoint.instanceId}
              model={endpoint.model}
              selection={endpoint.selection}
            />
          </Fragment>
        ))}
        {fromEndpoints.length > 0 ? (
          <ArrowRightIcon aria-hidden="true" className="size-3 shrink-0" />
        ) : null}
        <HandoffEndpoint
          providers={providerStatuses}
          instanceId={item.toProviderInstanceId}
          model={toModel}
          selection={toSelection}
        />
      </div>

      {item.summary ? (
        <div className="space-y-1">
          <div className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">
            Summary that moved with the chat
          </div>
          <div className="max-h-80 select-text overflow-y-auto whitespace-pre-wrap rounded-lg border border-border/60 bg-muted/40 p-2.5 font-mono text-2xs leading-relaxed text-muted-foreground">
            {item.summary}
          </div>
        </div>
      ) : null}

      <div className="border-t border-border/40 pt-1.5 text-2xs leading-tight text-muted-foreground/80">
        The new AI account does not get the old AI account's thinking or tool use. The AI can read
        the full history with{" "}
        <code className="rounded bg-muted/80 px-1 py-0.5 font-mono text-2xs text-foreground">
          leo_thread_read
        </code>
        .
      </div>
    </div>
  );
}

function HandoffEndpoint(props: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly instanceId: ProviderInstanceId;
  readonly model?: string | undefined;
  readonly selection?: ModelSelection | undefined;
}) {
  const entry = getProviderInstanceEntry(props.providers, props.instanceId);
  const model = props.model?.trim();
  const providerModel =
    model === undefined || model.length === 0
      ? undefined
      : entry?.models.find((candidate) => candidate.slug === model);
  const label =
    providerModel !== undefined
      ? getTriggerDisplayModelName(providerModel)
      : model !== undefined && model.length > 0
        ? model
        : (entry?.displayName ?? props.instanceId);
  const effort =
    props.selection === undefined
      ? undefined
      : resolveEffort(props.selection, entry?.models)?.label;
  const labelColor = providerTextColor(
    entry?.driverKind ?? ProviderDriverKind.make(props.instanceId),
  );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="inline-flex min-w-0 items-center gap-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <ProviderInstanceIcon
              driverKind={entry?.driverKind ?? ProviderDriverKind.make(props.instanceId)}
              displayName={entry?.displayName ?? props.instanceId}
              acpRegistryAgentId={entry?.acpRegistryAgentId}
              acpRegistryIconUrl={entry?.acpRegistryIconUrl}
              iconClassName="size-3"
            />
            <span
              className={cn("truncate font-medium", labelColor.className)}
              style={labelColor.style}
            >
              {label}
            </span>
            {effort ? <span className="shrink-0 text-muted-foreground/70">{effort}</span> : null}
          </span>
        }
      />
      <TooltipPopup>
        {entry?.displayName ?? props.instanceId} · {label}
        {effort ? ` · ${effort}` : ""}
      </TooltipPopup>
    </Tooltip>
  );
}

/** A same-harness model or effort change. Shows only what changed. */
export function ModelSwitchRow(props: {
  readonly providers: ReadonlyArray<ServerProvider> | undefined;
  readonly modelSwitch: OrchestrationV2ModelSwitch;
}) {
  const providers = props.providers ?? [];
  const change = resolveModelSwitchChange(props.modelSwitch, providers);
  if (change === null) return null;
  const describe = (selection: ModelSelection, effort: string | undefined) => {
    const provider = providers.find((candidate) => candidate.instanceId === selection.instanceId);
    const model = provider?.models.find((candidate) => candidate.slug === selection.model);
    const modelName = model ? getTriggerDisplayModelName(model) : selection.model;
    return [change.modelChanged ? modelName : null, effort].filter(Boolean).join(" ");
  };
  const { from, to } = props.modelSwitch;
  // One quiet line, no rules, so a switch takes the space of a caption.
  return (
    <div className="flex min-w-0 justify-center py-0.5 text-2xs text-muted-foreground/60">
      <span className="truncate">
        {describe(from, change.effort?.from)} → {describe(to, change.effort?.to)}
      </span>
    </div>
  );
}
