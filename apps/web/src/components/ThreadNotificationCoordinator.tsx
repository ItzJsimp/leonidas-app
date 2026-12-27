import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type PendingSubagentRequest,
  presentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { pendingSubagentRequestsByThread } from "@t3tools/client-runtime/state/threads";
import { useAtomValue } from "@effect/atom-react";
import { useNavigate, useParams } from "@tanstack/react-router";
import {
  completeFeedEvent,
  type EnvironmentId,
  type EventsSubscribeInput,
  type FeedEvent,
  type FeedEventDraft,
  type OrchestrationV2ThreadShell,
  SCHEDULED_TASK_STOPPED_REASON,
  type ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  MessageCircleQuestionIcon,
  ShieldQuestionIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { feedEventOpenTarget, openFeedEvent } from "../eventFeedOpen";
import { useEventFeedStore } from "../eventFeedStore";
import { isThreadPopoutFocused, isThreadPoppedOut } from "../threadPopoutStore";
import { popsUp } from "../notificationRules";
import { getClientSettings, useClientSettings } from "../hooks/useSettings";
import { useEnvironmentIds } from "../state/environments";
import { eventFeedLive, eventsAppend } from "../state/eventFeed";
import { serverEnvironment } from "../state/server";
import { subagentSpawnApprovalsLive } from "../state/subagents";
import { modelDisplayName } from "./subagents/spawnApproval.logic";
import { useEnvironmentQuery } from "../state/query";
import { environmentShell } from "../state/shell";
import { useAtomCommand } from "../state/use-atom-command";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  isInNotificationQuietHours,
  playNotificationSound,
  setNotificationBadge,
  unlockNotificationAudio,
} from "../threadNotifications";
import { resolveSidebarThreadStatus } from "./Sidebar.logic";
import { toastManager } from "./ui/toast";
import { makeAlertLimiter } from "../notificationLimiter";
import { addReplacingToast } from "./ui/replacingToast";
import { toastBody } from "./ui/toast.logic";
import { useActiveAiosWorkspace } from "./workspace/useActiveAiosWorkspace";

const NO_SCOPE: EventsSubscribeInput = {};

export function ThreadNotificationCoordinator() {
  const environmentIds = useEnvironmentIds();
  const workspace = useActiveAiosWorkspace();
  const mode = useClientSettings((settings) => settings.notificationMode);
  const inAppNotificationsEnabled = useClientSettings(
    (settings) => settings.inAppNotificationsEnabled,
  );
  const pending = useRef(
    new Map<string, { environmentId: EnvironmentId; notification: Notification }>(),
  );
  const onNotification = (environmentId: EnvironmentId, notification: Notification) => {
    pending.current.get(notification.tag)?.notification.close();
    pending.current.set(notification.tag, { environmentId, notification });
    setNotificationBadge(pending.current.size);
  };

  useEffect(() => {
    const activeIds = new Set(environmentIds);
    const count = pending.current.size;
    for (const [tag, entry] of pending.current) {
      if (activeIds.has(entry.environmentId)) continue;
      entry.notification.close();
      pending.current.delete(tag);
    }
    if (count !== pending.current.size) setNotificationBadge(pending.current.size);
  }, [environmentIds]);

  useEffect(() => {
    const clear = () => {
      for (const { notification } of pending.current.values()) notification.close();
      pending.current.clear();
      setNotificationBadge(0);
    };
    clear();
    if (!hasDesktopNotifications(mode)) return;
    const unsubscribe = window.desktopBridge?.onNotificationBadgeClear?.(clear);
    window.addEventListener("focus", clear);
    return () => {
      unsubscribe?.();
      window.removeEventListener("focus", clear);
      clear();
    };
  }, [mode]);

  useEffect(() => {
    if (!hasNotificationSound(mode)) return;
    document.addEventListener("pointerdown", unlockNotificationAudio);
    document.addEventListener("keydown", unlockNotificationAudio);
    return () => {
      document.removeEventListener("pointerdown", unlockNotificationAudio);
      document.removeEventListener("keydown", unlockNotificationAudio);
    };
  }, [mode]);

  if (mode === "off" && !inAppNotificationsEnabled) return null;

  return environmentIds.map((environmentId) => (
    <EnvironmentNotifications
      key={environmentId}
      environmentId={environmentId}
      // The active workspace belongs to the primary environment; others use their default.
      scope={
        environmentId === workspace.environmentId
          ? workspace.scopeReady
            ? workspace.scope
            : null
          : NO_SCOPE
      }
      onNotification={onNotification}
    />
  ));
}

interface NotificationState {
  readonly raw: OrchestrationV2ThreadShell;
  readonly subagentRequest: PendingSubagentRequest | null;
  readonly attention: string | null;
  readonly completion: number | null;
}

type ThreadNotificationKind = "input" | "completion";

/** A spawn card open this long raises an alert. Shorter waits stay quiet. */
const SPAWN_WAIT_ALERT_MS = 120_000;

function threadEventType(
  kind: ThreadNotificationKind,
  status: string,
  isDelegatedChild: boolean,
): string {
  if (kind === "completion") return isDelegatedChild ? "agent.child_finished" : "agent.finished";
  if (status === "approval") return "agent.needs_permission";
  if (status === "limited") return "agent.usage_limit";
  return "agent.failed";
}

function leadingIcon(event: FeedEvent) {
  if (event.level === "info")
    return <CircleCheckIcon aria-hidden className="size-4 text-success-foreground" />;
  if (event.level === "failed")
    return <CircleAlertIcon aria-hidden className="size-4 text-destructive-foreground" />;
  if (event.type === "agent.needs_permission")
    return <ShieldQuestionIcon aria-hidden className="size-4 text-warning-foreground" />;
  return <MessageCircleQuestionIcon aria-hidden className="size-4 text-info-foreground" />;
}

const alertLimiter = makeAlertLimiter();

/** Shows one new feed event: a toast while the window shows, a Windows notification while hidden. */
function usePresentFeedEvent(
  environmentId: EnvironmentId,
  onNotification: (environmentId: EnvironmentId, notification: Notification) => void,
  threadsRef: { readonly current: ReadonlyArray<OrchestrationV2ThreadShell> | null },
) {
  const navigate = useNavigate();
  const params = useParams({ strict: false });
  const active = useRef(params);
  useEffect(() => {
    active.current = params;
  }, [params]);

  return (event: FeedEvent) => {
    // The type's rule (Settings in Notifications): only Toast pops up, sounds or notifies.
    if (!popsUp(event, useEventFeedStore.getState().typeRules)) return;
    // One rule for every type: repeats and bursts stay in the Inbox and never alert.
    if (!alertLimiter.allow(event)) return;
    const thread = event.target?.thread;
    // A snoozed chat stays in Notifications and wakes with its snooze.
    const snoozedUntil = threadsRef.current?.find(
      (candidate) => candidate.id === thread,
    )?.snoozedUntil;
    if (snoozedUntil != null && DateTime.toEpochMillis(snoozedUntil) > Date.now()) return;
    // One window, one alert: a chat on screen needs no toast, sound or system alert.
    const windowShown = document.visibilityState !== "hidden";
    const threadRef =
      thread === undefined ? null : scopeThreadRef(environmentId, thread as ThreadId);
    if (threadRef !== null && isThreadPopoutFocused(threadRef)) return;
    if (
      windowShown &&
      threadRef !== null &&
      !isThreadPoppedOut(threadRef) &&
      active.current.environmentId === environmentId &&
      active.current.threadId === thread
    )
      return;
    const settings = getClientSettings();
    const quiet = isInNotificationQuietHours(settings);
    if (hasNotificationSound(settings.notificationMode) && !quiet) {
      void playNotificationSound(
        event.level === "info" ? "completion" : "input",
        () =>
          hasNotificationSound(getClientSettings().notificationMode) &&
          !isInNotificationQuietHours(getClientSettings()),
        settings.notificationVolume,
      );
    }
    const open = () => openFeedEvent(event, environmentId, navigate);
    if (!windowShown) {
      if (
        !hasDesktopNotifications(settings.notificationMode) ||
        quiet ||
        typeof Notification === "undefined" ||
        Notification.permission !== "granted"
      )
        return;
      try {
        const notification = new Notification(event.title, {
          ...(event.body === undefined ? {} : { body: event.body }),
          tag: `${environmentId}:${thread ?? event.id}`,
          silent: true,
        });
        onNotification(environmentId, notification);
        notification.addEventListener("click", () => {
          notification.close();
          window.focus();
          open();
        });
      } catch {
        // Some browsers expose Notification but reject desktop presentation.
      }
      return;
    }
    // The task celebration toast already shows a finished card while the window is open.
    if (event.type === "task.done") return;
    if (!settings.inAppNotificationsEnabled) return;
    const target = feedEventOpenTarget(event);
    // One toast per type: a repeat replaces the open one and counts the others.
    const toastId = addReplacingToast(event.type, (count) => ({
      type:
        event.level === "failed" ? "error" : event.level === "needs_you" ? "warning" : "success",
      title: event.title,
      ...(event.body === undefined ? {} : { description: toastBody(event.body, count - 1) }),
      data: { hideCopyButton: true, leadingIcon: leadingIcon(event) },
      ...(target === null
        ? {}
        : {
            actionProps: {
              children: event.actions?.[0]?.label ?? ("thread" in target ? "Open chat" : "Open"),
              onClick: () => {
                toastManager.close(toastId);
                open();
              },
            },
          }),
    }));
  };
}

function EnvironmentNotifications({
  environmentId,
  scope,
  onNotification,
}: {
  environmentId: EnvironmentId;
  /** null until the active workspace is known. */
  scope: EventsSubscribeInput | null;
  onNotification: (environmentId: EnvironmentId, notification: Notification) => void;
}) {
  const shell = useAtomValue(environmentShell.stateValueAtom(environmentId));
  const threads =
    shell.status === "live" && Option.isSome(shell.snapshot) ? shell.snapshot.value.threads : null;
  const previous = useRef(new Map<ThreadId, NotificationState>());
  const threadsRef = useRef(threads);
  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);
  const present = usePresentFeedEvent(environmentId, onNotification, threadsRef);
  const runAppend = useAtomCommand(eventsAppend, { reportFailure: false });
  const shellLive = threads !== null;
  const [feedReady, setFeedReady] = useState(false);
  useEffect(() => {
    if (!shellLive || feedReady) return;
    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    rafId = window.requestAnimationFrame(() => {
      timerId = setTimeout(() => setFeedReady(true), 150);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [shellLive, feedReady]);
  const feedAtom =
    scope === null || !shellLive || !feedReady
      ? null
      : eventFeedLive({ environmentId, input: scope });
  const feed = useEnvironmentQuery(feedAtom);

  useEffect(() => {
    if (feed.data) {
      useEventFeedStore.getState().setFeedIds(
        environmentId,
        feed.data.events.map((event) => event.id),
      );
    }
    return () => useEventFeedStore.getState().setFeedIds(environmentId, null);
  }, [environmentId, feed.data]);

  // Thread triggers go through the feed. With no AIOS to write to, or no feed listening yet
  // (workspace still loading), they also show directly so none is lost.
  const emit = (draft: FeedEventDraft) => {
    void runAppend({ environmentId, input: { ...scope, event: draft } }).then((result) => {
      if (result._tag !== "Success" || scope === null) present(completeFeedEvent(draft));
    });
  };

  useEffect(() => {
    for (const event of feed.data?.fresh ?? []) present(event);
  }, [feed.data, present]);

  // A spawn card that stays open for SPAWN_WAIT_ALERT_MS raises one alert (toast, phone).
  // A card answered sooner clears its timer, so a quick answer never alerts.
  const spawnApprovals = useEnvironmentQuery(
    subagentSpawnApprovalsLive({ environmentId, input: {} }),
  ).data;
  const emitRef = useRef(emit);
  useEffect(() => {
    emitRef.current = emit;
  });
  useEffect(() => {
    const timers = (spawnApprovals ?? []).map((approval) =>
      setTimeout(
        () =>
          emitRef.current({
            level: "needs_you",
            type: "agent.needs_permission",
            title: "Chat is waiting to start a helper",
            body: `${approval.threadTitle || "A chat"}: ${approval.subagent} on ${modelDisplayName(approval.model)}`.slice(
              0,
              500,
            ),
            actor: { kind: "app", name: "Leonidas" },
            target: { thread: approval.threadId },
            actions: [{ label: "Open chat", kind: "open_thread", ref: approval.threadId }],
            dedupe: `${environmentId}:spawn:${approval.id}`,
          }),
        Math.max(0, SPAWN_WAIT_ALERT_MS - (Date.now() - Date.parse(approval.requestedAt))),
      ),
    );
    return () => timers.forEach(clearTimeout);
  }, [environmentId, spawnApprovals]);

  // The server writes this notice to the feed. With no AIOS there is no feed, so an open app
  // raises it here when it sees a turn-off happen. The shared dedupe key keeps it to one.
  const automations = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
  ).data;
  const turnedOff = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (!automations) return;
    const stopped = automations.tasks.filter(
      (task) => !task.enabled && task.lastRunError === SCHEDULED_TASK_STOPPED_REASON,
    );
    for (const task of stopped) {
      if (turnedOff.current === null || turnedOff.current.has(task.id)) continue;
      emitRef.current({
        level: "needs_you",
        type: "automation.stopped",
        title: `Automation turned off: ${task.title}`.slice(0, 80),
        body: SCHEDULED_TASK_STOPPED_REASON,
        actor: { kind: "app", name: "Leonidas" },
        target: { automation: task.id },
        dedupe: `automation.stopped:${task.id}:${task.lastRunAt}`.slice(0, 200),
      });
    }
    turnedOff.current = new Set(stopped.map((task) => task.id));
  }, [automations]);

  useEffect(() => {
    if (threads === null) {
      previous.current.clear();
      return;
    }
    const next = new Map<ThreadId, NotificationState>();
    const subagentRequests = pendingSubagentRequestsByThread(threads);
    for (const rawThread of threads) {
      const isDelegatedChild = rawThread.lineage.relationshipToParent === "subagent";
      const prior = previous.current.get(rawThread.id);
      const subagentRequest = subagentRequests.get(rawThread.id) ?? null;
      if (prior?.raw === rawThread && prior.subagentRequest === subagentRequest) {
        next.set(rawThread.id, prior);
        continue;
      }
      const thread = presentThreadShell(environmentId, rawThread, subagentRequest);
      let status = resolveSidebarThreadStatus(thread);
      if (status === "ready" && thread.latestRun?.status === "failed") status = "failed";
      // Retired: input status fired on turn end for non-blocking user-input requests.
      const attention =
        status === "approval" || status === "failed" || status === "limited"
          ? `${thread.latestRun?.runId ?? ""}:${status}`
          : null;
      const completedAt = Date.parse(thread.latestRun?.completedAt ?? "");
      const completion =
        status === "ready" &&
        thread.latestRun?.status === "completed" &&
        Number.isFinite(completedAt)
          ? completedAt
          : (prior?.completion ?? null);
      next.set(thread.id, { raw: rawThread, subagentRequest, attention, completion });
      if (!prior || thread.archivedAt !== null) continue;
      const kind: ThreadNotificationKind | null =
        attention && attention !== prior.attention
          ? "input"
          : completion !== null && (prior.completion === null || completion > prior.completion)
            ? "completion"
            : null;
      if (!kind) continue;
      // Children report completion; their parent owns approval and input requests.
      // An automation run reports in the Project chat, and a quiet run reports nothing.
      if (isDelegatedChild && (kind !== "completion" || rawThread.automationRun)) continue;
      const startedAt = Date.parse(thread.latestRun?.startedAt ?? "");
      if (
        kind === "completion" &&
        !isDelegatedChild &&
        (!Number.isFinite(startedAt) || completedAt - startedAt < 120_000)
      )
        continue;
      const title =
        kind === "completion"
          ? isDelegatedChild
            ? "Delegated task finished"
            : "Chat finished"
          : status === "approval"
            ? "Chat needs permission"
            : status === "limited"
              ? "Usage limit reached"
              : "Chat failed";
      emit({
        level: kind === "completion" ? "info" : status === "failed" ? "failed" : "needs_you",
        type: threadEventType(kind, status, isDelegatedChild),
        title,
        body: thread.title.slice(0, 500),
        actor: { kind: "app", name: "Leonidas" },
        target: { thread: thread.id },
        actions: [{ label: "Open chat", kind: "open_thread", ref: thread.id }],
        // Two open clients both write the trigger; the fold keeps it to one event.
        dedupe: `${environmentId}:${thread.id}:${kind === "completion" ? completion : attention}`,
      });
    }
    previous.current = next;
  }, [emit, environmentId, threads]);

  return null;
}
