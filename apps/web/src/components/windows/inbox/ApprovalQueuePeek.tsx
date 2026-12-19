import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { derivePendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import {
  BotIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  FileTextIcon,
  TerminalIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { toastManager } from "~/components/ui/toast";
import { openFeedEvent } from "~/eventFeedOpen";
import { useEventFeedStore } from "~/eventFeedStore";
import { cn } from "~/lib/utils";
import { useThreadProjection } from "~/state/entities";
import { subagentRespondSpawnApproval } from "~/state/subagents";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { modelDisplayName } from "../../subagents/spawnApproval.logic";
import { plainEventTitle } from "../../twoState/eventText";
import { eventIds } from "../../twoState/railFeed";
import { queueAge, type QueueItem, type QueueKind } from "./approvalQueue.logic";

export const KIND_LABEL: Record<QueueKind, string> = {
  approval: "Approval",
  question: "Question",
  review: "Review",
  failed: "Failed",
};

/** Solid fill with white text. Each fill is its token darkened 35% so white text keeps 4.5:1 in every theme. */
const KIND_CHIP: Record<QueueKind, string> = {
  approval: "bg-[color-mix(in_srgb,var(--state),black_35%)]",
  question: "bg-[color-mix(in_srgb,var(--state),black_35%)]",
  review: "bg-[color-mix(in_srgb,var(--chart-good),black_35%)]",
  failed: "bg-[color-mix(in_srgb,var(--error),black_35%)]",
};

const REQUEST_TITLE: Record<string, string> = {
  command: "Run shell command",
  "file-read": "Read files",
  "file-change": "Change files",
  "mcp-elicitation": "Tool request",
  permission: "Permission request",
};

export function ItemIcon({
  item,
  className,
}: {
  readonly item: QueueItem;
  readonly className: string;
}) {
  if (item.source === "subagent") return <BotIcon aria-hidden className={className} />;
  if (item.kind === "question") return <CircleHelpIcon aria-hidden className={className} />;
  if (item.kind === "review") return <CircleCheckIcon aria-hidden className={className} />;
  if (item.kind === "failed") return <TriangleAlertIcon aria-hidden className={className} />;
  return item.source === "thread" ? (
    <TerminalIcon aria-hidden className={className} />
  ) : (
    <FileTextIcon aria-hidden className={className} />
  );
}

function failureMessage(result: Parameters<typeof squashAtomCommandFailure>[0]): string {
  const failure = squashAtomCommandFailure(result);
  return failure instanceof Error && failure.message.length > 0
    ? failure.message
    : "The answer did not reach the server. Try again.";
}

export interface PeekModel {
  readonly title: string;
  readonly meta: ReadonlyArray<string>;
  readonly detailLabel: string;
  readonly detail: string | null;
  readonly files: ReadonlyArray<string>;
  readonly question: {
    readonly text: string;
    readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  } | null;
  /** True when Approve (A) and Deny work on this item. */
  readonly decidable: boolean;
  readonly busy: boolean;
  readonly choice: string | null;
  readonly setChoice: (value: string) => void;
  readonly approve: () => void;
  readonly deny: () => void;
  readonly sendAnswer: () => void;
  readonly openChat: () => void;
  readonly markRead: () => void;
  readonly dismiss: () => void;
}

/** Reads the one selected item. It is the only place that subscribes to a chat projection. */
export function usePeek(
  item: QueueItem | undefined,
  environmentId: string | null,
  onCleared: (item: QueueItem, label: string) => void,
): PeekModel | null {
  const navigate = useNavigate();
  const markRead = useEventFeedStore((store) => store.markRead);
  const dismissAll = useEventFeedStore((store) => store.dismissAll);
  const respondApproval = useOrchestrationCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const respondInput = useOrchestrationCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const respondSpawn = useAtomCommand(subagentRespondSpawnApproval, { reportFailure: false });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pick, setPick] = useState<{ readonly id: string; readonly value: string } | null>(null);

  const liveThread = item?.source === "thread" && item.threadId !== null;
  const ref =
    liveThread && item.environmentId
      ? scopeThreadRef(item.environmentId as EnvironmentId, item.threadId as ThreadId)
      : null;
  const projection = useThreadProjection(ref)?.projection ?? null;
  if (!item) return null;

  const pending = projection ? derivePendingThreadRequests(projection) : null;
  const approval = pending?.approvals[0] ?? null;
  const input = pending?.userInputs[0] ?? null;
  const oneQuestion = input && input.questions.length === 1 ? input.questions[0]! : null;
  const busy = busyId === item.id;
  const choice = pick?.id === item.id ? pick.value : null;
  const feedEnv = (item.environmentId ?? environmentId) as EnvironmentId | null;

  const run = async (
    task: () => Promise<{ readonly _tag: string } | undefined>,
    label: string,
  ): Promise<void> => {
    if (busyId !== null) return;
    setBusyId(item.id);
    const result = await task();
    setBusyId(null);
    if (result === undefined || result._tag === "Success") {
      onCleared(item, label);
    } else if (!isAtomCommandInterrupted(result as never)) {
      toastManager.add({
        type: "error",
        title: failureMessage(result as never),
      });
    }
  };

  const openChat = () => {
    if (item.event && feedEnv) {
      markRead(eventIds(item.event));
      openFeedEvent(item.event, feedEnv, navigate);
      return;
    }
    if (item.threadId && feedEnv) {
      void navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId: feedEnv, threadId: item.threadId as ThreadId },
      });
    }
  };

  const decide = (decision: "accept" | "decline") => {
    const title = plainEventTitle(item.title);
    if (item.spawn && feedEnv) {
      const spawn = item.spawn;
      void run(
        () =>
          respondSpawn({
            environmentId: feedEnv,
            input: {
              id: spawn.id,
              decision: { kind: decision === "accept" ? "allow_once" : "deny" },
            },
          }),
        `${decision === "accept" ? "Approved" : "Denied"} ${title}`,
      );
      return;
    }
    if (approval && approval.responseCapability === "live" && item.threadId && feedEnv) {
      void run(
        () =>
          respondApproval({
            environmentId: feedEnv,
            input: {
              threadId: item.threadId as ThreadId,
              requestId: approval.requestId,
              decision,
            },
          }),
        `${decision === "accept" ? "Approved" : "Denied"} ${REQUEST_TITLE[approval.requestKind] ?? "request"}`,
      );
    }
  };

  const decidable =
    item.kind === "approval" &&
    (item.spawn !== undefined || (approval !== null && approval.responseCapability === "live"));

  const spawn = item.spawn;
  const base = {
    busy,
    choice,
    decidable,
    openChat,
    approve: () => decide("accept"),
    deny: () => decide("decline"),
    setChoice: (value: string) => setPick({ id: item.id, value }),
    markRead: () => {
      if (item.event) markRead(eventIds(item.event));
      onCleared(item, `Read ${plainEventTitle(item.title)}`);
    },
    dismiss: () => {
      if (item.event) dismissAll([...eventIds(item.event)]);
      onCleared(item, `Dismissed ${plainEventTitle(item.title)}`);
    },
    sendAnswer: () => {
      if (!input || !oneQuestion || choice === null || !item.threadId || !feedEnv) return;
      void run(
        () =>
          respondInput({
            environmentId: feedEnv,
            input: {
              threadId: item.threadId as ThreadId,
              requestId: input.requestId,
              answers: { [oneQuestion.id]: choice },
            },
          }),
        `Answered ${oneQuestion.header}`,
      );
    },
  };

  if (spawn) {
    return {
      ...base,
      title: `Start ${spawn.subagent}`,
      meta: [
        modelDisplayName(spawn.model),
        ...(spawn.roughCost ? [spawn.roughCost] : []),
        spawn.account,
      ],
      detailLabel: "Task",
      detail: spawn.task?.trim() || spawn.reason.trim() || null,
      files: spawn.filesInScope,
      question: null,
    };
  }
  if (item.source === "thread") {
    return {
      ...base,
      title: approval ? (REQUEST_TITLE[approval.requestKind] ?? "Approval needed") : item.title,
      meta: [],
      detailLabel: approval ? "Command" : "Question",
      detail: approval ? (approval.detail ?? null) : (oneQuestion?.question ?? null),
      files: [],
      question:
        oneQuestion &&
        input?.responseCapability !== "not_resumable" &&
        oneQuestion.options.length > 0
          ? {
              text: oneQuestion.question,
              options: oneQuestion.options.map((option) => ({
                value: option.value ?? option.label,
                label: option.label,
              })),
            }
          : null,
    };
  }
  return {
    ...base,
    title: plainEventTitle(item.title),
    meta: item.event ? [item.event.actor.name] : [],
    detailLabel: item.kind === "failed" ? "Cause" : "Summary",
    detail: item.event?.body?.trim() || null,
    files: [],
    question: null,
  };
}

export function KindChip({ kind }: { readonly kind: QueueKind }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-md px-2 text-2xs font-medium text-white",
        KIND_CHIP[kind],
      )}
    >
      {KIND_LABEL[kind]}
    </span>
  );
}

export function ThreadPill({ title }: { readonly title: string }) {
  return (
    <span className="inline-flex h-5 min-w-0 max-w-full items-center gap-1.5 rounded-md border border-input bg-surface-raised px-2 text-2xs text-foreground">
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-state" />
      <span className="truncate">{title}</span>
    </span>
  );
}

function CodeBlock({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </h3>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-code px-3 py-2.5 font-mono text-xs leading-5 text-code-foreground">
        {children}
      </pre>
    </section>
  );
}

export function PeekBody({
  item,
  peek,
  now,
  header,
}: {
  readonly item: QueueItem;
  readonly peek: PeekModel;
  readonly now: number;
  readonly header: boolean;
}) {
  return (
    <>
      {header ? (
        <>
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-muted-foreground">
              <ItemIcon item={item} className="size-4" />
            </span>
            <h2 className="min-w-0 truncate text-base font-semibold">{peek.title}</h2>
            <KindChip kind={item.kind} />
          </div>
          <div className="mb-5 mt-2.5 flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {item.threadTitle ? <ThreadPill title={item.threadTitle} /> : null}
            {peek.meta.map((entry) => (
              <span key={entry}>{entry}</span>
            ))}
            <span className="tabular-nums">asked {queueAge(item.at, now)} ago</span>
          </div>
        </>
      ) : null}
      {peek.detail ? <CodeBlock label={peek.detailLabel}>{peek.detail}</CodeBlock> : null}
      {peek.files.length > 0 ? (
        <CodeBlock label="Files in scope">{peek.files.join("\n")}</CodeBlock>
      ) : null}
      {peek.question ? (
        <section className="mb-5" aria-label="Answer options">
          <h3 className="mb-2 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            Pick an answer
          </h3>
          <div className="flex flex-col gap-2">
            {peek.question.options.map((option) => (
              <Button
                key={option.value}
                variant={peek.choice === option.value ? "secondary" : "outline"}
                aria-pressed={peek.choice === option.value}
                className="h-11 justify-start sm:h-8"
                onClick={() => peek.setChoice(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </section>
      ) : null}
      {!peek.detail && !peek.question && peek.files.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Open the chat to see the full request and answer it there.
        </p>
      ) : null}
    </>
  );
}

/** The action row. One filled red button; the rest are outline or ghost. */
export function PeekActions({
  item,
  peek,
  onSkip,
  phone,
}: {
  readonly item: QueueItem;
  readonly peek: PeekModel;
  readonly onSkip: () => void;
  readonly phone: boolean;
}) {
  const size = phone ? "lg" : "default";
  const touch = phone ? "min-h-11" : undefined;
  const answerable = peek.question !== null;
  return (
    <div
      className={cn(
        "flex items-center gap-2",
        phone
          ? "border-t border-border bg-background px-4 pb-6 pt-4"
          : "h-14 shrink-0 border-t border-border px-6",
      )}
    >
      <Button variant="ghost-muted" size={size} className={touch} onClick={onSkip}>
        Skip {phone ? null : <Kbd>S</Kbd>}
      </Button>
      <span className="flex-1" />
      {item.event ? (
        <>
          {item.kind === "failed" ? (
            <Button variant="outline" size={size} className={touch} onClick={peek.dismiss}>
              Dismiss
            </Button>
          ) : (
            <Button variant="outline" size={size} className={touch} onClick={peek.markRead}>
              Mark read
            </Button>
          )}
          <Button size={size} className={cn(touch, phone && "flex-1")} onClick={peek.openChat}>
            Open chat
          </Button>
        </>
      ) : peek.decidable ? (
        <>
          <Button
            variant="outline"
            size={size}
            className={touch}
            disabled={peek.busy}
            onClick={peek.deny}
          >
            Deny
          </Button>
          <Button
            size={size}
            className={cn(touch, phone && "flex-1")}
            disabled={peek.busy}
            onClick={peek.approve}
          >
            Approve {phone ? null : <Kbd>A</Kbd>}
          </Button>
        </>
      ) : answerable ? (
        <>
          <Button variant="outline" size={size} className={touch} onClick={peek.openChat}>
            Open chat
          </Button>
          <Button
            size={size}
            className={cn(touch, phone && "flex-1")}
            disabled={peek.busy || peek.choice === null}
            onClick={peek.sendAnswer}
          >
            Send answer
          </Button>
        </>
      ) : (
        <Button size={size} className={cn(touch, phone && "flex-1")} onClick={peek.openChat}>
          Open chat
        </Button>
      )}
    </div>
  );
}
