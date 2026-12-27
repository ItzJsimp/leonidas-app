import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { useStableCallback } from "~/hooks/useStableCallback";
import {
  createHandoffDraft,
  type PendingHandoff,
  readHandoffRun,
  usePendingHandoffStore,
} from "~/lib/handoffToNewChat";
import { selectProjectGroupingSettings } from "~/logicalProject";
import { useThreadProjection, useThreadShell } from "~/state/entities";
import { resolveThreadRouteTarget } from "~/threadRoutes";
import { toastManager } from "../ui/toast";

// After a restart, the server stops the run first and resumes it a moment later.
const RESUME_GRACE_MS = 10_000;

/** Opens the new chat when the agent finishes a handoff, even when the user left the old chat. */
export function HandoffCoordinator() {
  const pending = usePendingHandoffStore((store) => store.pending);
  return Object.entries(pending).map(([key, handoff]) => (
    <HandoffWatcher key={`${key}:${handoff.messageId}`} handoff={handoff} />
  ));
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

  /** Takes the entry off the shared list. False when another window took it first. */
  const claim = useStableCallback(() => {
    // shortcut: two windows can still race inside one tick; use navigator.locks if that shows up.
    void usePendingHandoffStore.persist.rehydrate();
    const store = usePendingHandoffStore.getState();
    if (store.pending[scopedThreadKey(threadRef)]?.messageId !== messageId) return false;
    store.remove(threadRef);
    return true;
  });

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
    if (status !== "failed") return;
    const timer = window.setTimeout(fail, RESUME_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [status, fail]);

  return null;
}
