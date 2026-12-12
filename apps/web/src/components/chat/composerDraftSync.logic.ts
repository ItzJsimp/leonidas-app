import type { ComposerDraftSyncEntry } from "@t3tools/contracts";

/** What this browser last agreed on with the server for one thread. */
export interface DraftSyncMeta {
  readonly updatedAt: number;
  /** Null until a first sync. Unsent local text is a prompt that differs from this. */
  readonly syncedPrompt: string | null;
}

export const EMPTY_DRAFT_SYNC_META: DraftSyncMeta = { updatedAt: 0, syncedPrompt: null };

/** Local text the server has not seen yet. A fresh browser with an empty composer has nothing to send. */
export function hasUnsentLocalEdit(local: string, meta: DraftSyncMeta): boolean {
  return local !== (meta.syncedPrompt ?? "");
}

/**
 * The remote prompt to apply, or null. Remote wins only when it is newer, came from another device,
 * differs from the composer, and the composer has no unsent edit of its own.
 */
export function remotePromptToApply(input: {
  readonly local: string;
  readonly meta: DraftSyncMeta;
  readonly remote: ComposerDraftSyncEntry | undefined;
  readonly deviceId: string;
}): ComposerDraftSyncEntry | null {
  const { local, meta, remote, deviceId } = input;
  if (!remote || remote.deviceId === deviceId) return null;
  if (remote.updatedAt <= meta.updatedAt) return null;
  if (remote.prompt === local) return null;
  if (hasUnsentLocalEdit(local, meta)) return null;
  return remote;
}
