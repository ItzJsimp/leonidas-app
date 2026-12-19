import { useEffect, useRef } from "react";
import { shouldNudgeContextHandoff, type ContextWindowSnapshot } from "../../lib/contextWindow";
import { toastManager } from "../ui/toast";
import { Button } from "../ui/button";

export function ContextHandoffNudge({
  chatKey,
  session,
  contextWindow,
  onHandoff,
}: {
  readonly chatKey: string;
  /** The session this chat is in. Each handoff starts the next one. */
  readonly session: number;
  readonly contextWindow: ContextWindowSnapshot | null;
  readonly onHandoff?: () => void;
}) {
  const shown = useRef<{ readonly session: number; toastId?: string }>(null);
  const shouldNudge = shouldNudgeContextHandoff(contextWindow);

  // A handoff answers the nudge of the session before it.
  useEffect(() => {
    const open = shown.current;
    if (open?.toastId && open.session !== session) toastManager.close(open.toastId);
  }, [session]);

  useEffect(() => {
    if (!shouldNudge || shown.current?.session === session) return;
    const storageKey = `context-handoff-nudge:${chatKey}${session > 1 ? `:${session}` : ""}`;
    try {
      if (window.localStorage.getItem(storageKey) === "shown") return;
      window.localStorage.setItem(storageKey, "shown");
    } catch {
      // Storage can be disabled; still show only once while this chat is mounted.
    }
    const open: { session: number; toastId?: string } = { session };
    shown.current = open;
    const toastId = toastManager.add({
      type: "info",
      title: "Think about a handoff",
      description: (
        <span className="flex flex-col items-start gap-2">
          <span>
            This chat has used at least 45% of its memory. Hand off to a fresh session when you
            reach a good place to stop.
          </span>
          {onHandoff ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                toastManager.close(toastId);
                onHandoff();
              }}
            >
              Handoff
            </Button>
          ) : null}
        </span>
      ),
      timeout: 0,
      actionProps: {
        children: "Ask me later",
        onClick: () => toastManager.close(toastId),
      },
    });
    open.toastId = toastId;
  }, [chatKey, session, shouldNudge, onHandoff]);

  // No line when the service hides its memory size: the user cannot act on it.
  return null;
}
