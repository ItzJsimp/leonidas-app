import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

import { sortThreads } from "~/lib/threadSort";
import { resolveThreadStatusPill } from "~/components/Sidebar.logic";
import { formatRelativeTimeLabel } from "~/timestampFormat";

export const PHONE_RECENT_CHAT_LIMIT = 6;

export interface PhoneChatRow {
  readonly key: string;
  readonly environmentId: EnvironmentThreadShell["environmentId"];
  readonly threadId: EnvironmentThreadShell["id"];
  readonly title: string;
  /** A state worth a glance (Working, Needs permission, Failed), else empty. */
  readonly status: string;
  readonly dotClass: string | null;
  readonly time: string;
}

/** The newest open chats for the phone drawer, with the state that tells you which one needs you. */
export function phoneRecentChats(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  nowMs: number = Date.now(),
  limit: number = PHONE_RECENT_CHAT_LIMIT,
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
        time: formatRelativeTimeLabel(
          thread.latestUserMessageAt ?? thread.updatedAt ?? thread.createdAt,
          nowMs,
        ),
      };
    });
}
