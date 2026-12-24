import type { ScopedThreadRef, ThreadId } from "@t3tools/contracts";

import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useChildThreadInputs, useQuietThreadShell } from "~/state/entities";

import { isProjectChat } from "./projectChat.logic";

/** Whether this chat is its project's Project chat, with the feature switched on. */
export function useIsProjectChat(ref: ScopedThreadRef): boolean {
  const settings = useEnvironmentSettings(ref.environmentId);
  const thread = useQuietThreadShell(ref);
  return isProjectChat(settings, thread?.source);
}

export type HelperAsk = "approval" | "question";

/** What this helper of the Project chat waits on the user for, or null. */
export function useHelperAsk(
  projectChatRef: ScopedThreadRef | null,
  childThreadId: ThreadId | null,
): HelperAsk | null {
  const inputs = useChildThreadInputs(projectChatRef);
  const child = inputs.find((input) => input.id === childThreadId);
  if (child === undefined) return null;
  return child.hasPendingApprovals ? "approval" : "question";
}
