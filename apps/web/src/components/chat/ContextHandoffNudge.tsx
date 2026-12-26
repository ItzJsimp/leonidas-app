import { useEffect } from "react";
import { shouldNudgeContextHandoff, type ContextWindowSnapshot } from "../../lib/contextWindow";
import { toastManager } from "../ui/toast";
import { Button } from "../ui/button";

const FULL_CONTEXT_USE = 0.55;

// Storage can be disabled; an answer still holds until the window closes.
const answered = new Set<string>();

function isAnswered(storageKey: string): boolean {
  if (answered.has(storageKey)) return true;
  try {
    return window.localStorage.getItem(storageKey) === "shown";
  } catch {
    return false;
  }
}

function rememberAnswer(storageKey: string) {
  answered.add(storageKey);
  try {
    window.localStorage.setItem(storageKey, "shown");
  } catch {
    // `answered` holds it.
  }
}

/** Suggests a handoff at 45% of the chat memory, and offers the new chat once more at 55%. */
export function ContextHandoffNudge({
  chatKey,
  session,
  contextWindow,
  offerWhenFull,
  pending,
  onHandoff,
}: {
  readonly chatKey: string;
  /** The session this chat is in. A handoff inside the chat starts the next one. */
  readonly session: number;
  readonly contextWindow: ContextWindowSnapshot | null;
  readonly offerWhenFull: boolean;
  /** A handoff has started, which answers the open suggestion. */
  readonly pending: boolean;
  /** Omitted while a reply runs. The suggestion waits, so its button always works. */
  readonly onHandoff?: () => void;
}) {
  const full = offerWhenFull && shouldNudgeContextHandoff(contextWindow, FULL_CONTEXT_USE);
  const storageKey =
    full || shouldNudgeContextHandoff(contextWindow)
      ? `context-handoff-nudge:${chatKey}${session > 1 ? `:${session}` : ""}${full ? ":full" : ""}`
      : null;

  useEffect(() => {
    if (pending && storageKey !== null) rememberAnswer(storageKey);
  }, [pending, storageKey]);

  useEffect(() => {
    if (storageKey === null || onHandoff === undefined || isAnswered(storageKey)) return;
    const answer = () => {
      rememberAnswer(storageKey);
      toastManager.close(toastId);
    };
    const toastId = toastManager.add({
      type: "info",
      title: full ? "This chat is over half full" : "Think about a handoff",
      description: (
        <span className="flex flex-col items-start gap-2">
          <span>
            {full
              ? "Continue in a new chat? The AI writes a short document first. You send the first message."
              : "This chat has used at least 45% of its memory. Hand off to a new chat when you reach a good place to stop."}
          </span>
          <Button
            size="xs"
            variant={full ? "outline" : "ghost"}
            onClick={() => {
              answer();
              onHandoff();
            }}
          >
            Handoff
          </Button>
        </span>
      ),
      timeout: 0,
      data: { onClose: () => rememberAnswer(storageKey) },
      actionProps: { children: "Not now", onClick: answer },
    });
    // Leaving the chat closes the suggestion, so its button never acts on another chat.
    return () => toastManager.close(toastId);
  }, [storageKey, full, onHandoff]);

  // No line when the service hides its memory size: the user cannot act on it.
  return null;
}
