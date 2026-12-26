import { CheckIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import type { ChatRowState } from "./projectList.logic";

const CHAT_STATE: Record<
  Exclude<ChatRowState, "seen" | "none">,
  { label: string; tone: string }
> = {
  needsYou: { label: "Needs you", tone: "text-warning-foreground" },
  failed: { label: "Failed", tone: "text-error-foreground" },
  limited: { label: "Limited", tone: "text-warning-foreground" },
  working: { label: "Working", tone: "text-state-text" },
  waiting: { label: "Waiting", tone: "text-sidebar-muted-foreground" },
  done: { label: "Done", tone: "text-sidebar-foreground" },
};

export function chatStateLabel(state: ChatRowState): string | null {
  if (state === "none") return null;
  return state === "seen" ? "Done" : CHAT_STATE[state].label;
}

/** The state of a chat in the main column: one word, or a check once the user has seen it. */
export function ChatState({ state }: { readonly state: ChatRowState }) {
  if (state === "none") return null;
  if (state === "seen")
    return (
      <CheckIcon
        role="img"
        aria-label="Done"
        className="size-3.5 shrink-0 text-sidebar-muted-foreground"
      />
    );
  const { label, tone } = CHAT_STATE[state];
  return <span className={cn("shrink-0 text-xs", tone)}>{label}</span>;
}
