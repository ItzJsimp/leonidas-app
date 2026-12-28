import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { useStableCallback } from "~/hooks/useStableCallback";
import {
  createHandoffDraft,
  hasUnfinishedRun,
  type PendingHandoff,
  readHandoffRun,
  usePendingHandoffStore,
} from "~/lib/handoffToNewChat";
import { selectProjectGroupingSettings } from "~/logicalProject";
import { useThreadProjection, useThreadShell } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { resolveThreadRouteTarget } from "~/threadRoutes";
import { toastManager } from "../ui/toast";

// After a restart, the server stops the run first and resumes it a moment later.
const RESUME_GRACE_MS = 10_000;

/** Opens the new chat when the agent finishes a handoff, even when the user left the old chat. */
export function HandoffCoordinator() {
  const pending = usePendingHandoffStore((store) => store.pending);
  return Object.entries(pending).map(([key, handoff]) => {
    const Watcher = handoff.inPlace ? QueuedInPlaceHandoff : HandoffWatcher;
    return <Watcher key={`${key}:${handoff.messageId}`} handoff={handoff} />;
  });
}

/** Takes the entry off the shared list. False when another window took it first. */
function claimHandoff({ threadRef, messageId }: PendingHandoff): boolean {
  // shortcut: two windows can still race inside one tick; use navigator.locks if that shows up.
  void usePendingHandoffStore.persist.rehydrate();
  const store = usePendingHandoffStore.getState();
  if (store.pending[scopedThreadKey(threadRef)]?.messageId !== messageId) return false;
  store.remove(threadRef);
  return true;
}

/** Starts a queued in-chat handoff when the current reply and the queued messages are done. */
function QueuedInPlaceHandoff({ handoff }: { readonly handoff: PendingHandoff }) {
  const { threadRef } = handoff;
  const projection = useThreadProjection(threadRef)?.projection ?? null;
  const handoffThread = useAtomCommand(threadEnvironment.handoff, { reportFailure: false });
  const idle = projection !== null && !hasUnfinishedRun(projection.runs);

  const startNow = useStableCallback(() => {
    if (!claimHandoff(handoff)) return;
    void handoffThread({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, trigger: "manual" },
    }).then((result) => {
      if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: "Could not hand off the chat",
        description: error instanceof Error ? error.message : String(error),
      });
    });
  });

  useEffect(() => {
    const toastId = toastManager.add({
      type: "info",
      title: "Handoff queued",
      description: "It starts after the current work.",
      timeout: 0,
      actionProps: {
        children: "Cancel",
        onClick: () => {
          claimHandoff(handoff);
        },
      },
    });
    return () => toastManager.close(toastId);
  }, [handoff]);

  useEffect(() => {
    if (idle) startNow();
  }, [idle, startNow]);

  return null;
}

function HandoffWatcher({ handoff }: { readonly handoff: PendingHandoff }) {
  const { threadRef, messageId } = handoff;
  const router = useRouter();
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const shell = useThreadShell(threadRef);
  const projection = useThreadProjection(threadRef)?.projection ?? null;
  const result = projection === null ? null : readHandoffRun(projection, messageId);

  const status = result?.status ?? "working";
  const prompt = result?.status === "ready" ? result.prompt : null;

  const claim = useStableCallback(() => claimHandoff(handoff));

  const fail = useStableCallback(() => {
    if (!claim()) return;
    toastManager.add({
      type: "error",
      title: "The handoff did not finish",
      description: `No new chat was made for "${shell?.title ?? "this chat"}". Read the last reply there, then try again.`,
    });
  });

  const openNewChat = useStableCallback((readyPrompt: string) => {
    if (shell === null || !claim()) return;
    const draftId = createHandoffDraft(shell, readyPrompt, groupingSettings);
    const open = () => void router.navigate({ to: "/draft/$draftId", params: { draftId } });
    const route = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
    if (
      route?.kind === "server" &&
      scopedThreadKey(route.threadRef) === scopedThreadKey(threadRef)
    ) {
      open();
      return;
    }
    // The user is somewhere else. Keep them there and offer the new chat.
    const toastId = toastManager.add({
      type: "success",
      title: "Your new chat is ready",
      description: `Continues "${shell.title}". Nothing is sent yet.`,
      timeout: 0,
      actionProps: {
        children: "Open new chat",
        onClick: () => {
          toastManager.close(toastId);
          open();
        },
      },
    });
  });

  const shellReady = shell !== null;
  useEffect(() => {
    if (prompt !== null && shellReady) openNewChat(prompt);
  }, [prompt, shellReady, openNewChat]);

  useEffect(() => {
    if (status === "removed") claim();
  }, [status, claim]);

  useEffect(() => {
    if (status !== "failed") return;
    const timer = window.setTimeout(fail, RESUME_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [status, fail]);

  return null;
}
