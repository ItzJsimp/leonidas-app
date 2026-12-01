import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

import { sortThreads } from "~/lib/threadSort";
import { resolveThreadStatusPill } from "~/components/Sidebar.logic";
import { formatRelativeTimeLabel } from "~/timestampFormat";

export const PHONE_RECENT_CHAT_LIMIT = 6;
/** "Show all chats" stops here so a long history does not build a huge list. */
export const PHONE_ALL_CHAT_LIMIT = 100;

/** "claude-opus-5-5" to "Opus 5.5", "gpt-6-luna" to "GPT-6 Luna". Unknown ids stay as they are. */
export function modelShortName(model: string): string {
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(model);
  if (claude !== null) {
    const family = `${claude[1]![0]!.toUpperCase()}${claude[1]!.slice(1)}`;
    return `${family} ${claude[3] === undefined ? claude[2] : `${claude[2]}.${claude[3]}`}`;
  }
  const gpt = /^gpt-(\d+(?:\.\d+)?)(?:-([a-z][\w-]*))?$/.exec(model);
  if (gpt !== null) {
    const rest = gpt[2] === undefined ? "" : ` ${gpt[2][0]!.toUpperCase()}${gpt[2].slice(1)}`;
    return `GPT-${gpt[1]}${rest}`;
  }
  return model;
}

export interface PhoneChatRow {
  readonly key: string;
  readonly environmentId: EnvironmentThreadShell["environmentId"];
  readonly threadId: EnvironmentThreadShell["id"];
  readonly title: string;
  /** A state worth a glance (Working, Needs permission, Failed), else empty. */
  readonly status: string;
  readonly dotClass: string | null;
  /** Text color for the status pill. */
  readonly statusClass: string | null;
  readonly project: string;
  readonly model: string;
  readonly time: string;
}

/** The newest open chats for the phone drawer, with the state that tells you which one needs you. */
export function phoneRecentChats(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  nowMs: number = Date.now(),
  limit: number = PHONE_RECENT_CHAT_LIMIT,
  /** Project names by "environmentId:projectId". */
  projectTitles: ReadonlyMap<string, string> = new Map(),
): ReadonlyArray<PhoneChatRow> {
  return sortThreads(
    threads.filter((thread) => thread.archivedAt === null),
    "updated_at",
  )
    .slice(0, limit)
    .map((thread) => {
      const pill = resolveThreadStatusPill({ thread });
      return {
        key: `${thread.environmentId}:${thread.id}`,
        environmentId: thread.environmentId,
        threadId: thread.id,
        title: thread.title.trim() || "New chat",
        status: pill?.label ?? "",
        dotClass: pill?.dotClass ?? null,
        statusClass: pill?.colorClass ?? null,
        project: projectTitles.get(`${thread.environmentId}:${thread.projectId}`) ?? "",
        model: modelShortName(thread.modelSelection.model),
        time: formatRelativeTimeLabel(
          thread.latestUserMessageAt ?? thread.updatedAt ?? thread.createdAt,
          nowMs,
        ),
      };
    });
}
