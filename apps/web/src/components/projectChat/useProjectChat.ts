import type { ScopedThreadRef, ThreadId } from "@t3tools/contracts";

import { useEnvironmentSettings } from "~/hooks/useSettings";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import {
  readThreadShell,
  useChildThreadInputs,
  useQuietThreadShell,
  useServerConfigs,
} from "~/state/entities";
import { environmentServerConfigsAtom } from "~/state/server";

import { isProjectChat } from "./projectChat.logic";

/** Projects come first while a connected machine has the Project chat switch (Settings, Labs) on. */
export function useProjectsFirst(): boolean {
  return [...useServerConfigs().values()].some((config) => config.settings.projectChatEnabled);
}

/** Whether this chat is its project's Project chat, with the feature switched on. */
export function useIsProjectChat(ref: ScopedThreadRef): boolean {
  const settings = useEnvironmentSettings(ref.environmentId);
  const thread = useQuietThreadShell(ref);
  return isProjectChat(settings, thread?.source);
}

/** The same answer for an event handler, at the moment of the event. */
export function readIsProjectChat(ref: ScopedThreadRef): boolean {
  const config = appAtomRegistry.get(environmentServerConfigsAtom).get(ref.environmentId);
  return config !== undefined && isProjectChat(config.settings, readThreadShell(ref)?.source);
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
