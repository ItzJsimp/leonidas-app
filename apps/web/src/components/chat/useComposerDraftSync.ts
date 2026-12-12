import { type ComposerDraftSyncEntry, type EnvironmentId, type ThreadId } from "@t3tools/contracts";
import { useEffect, useRef } from "react";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { randomUUID } from "../../lib/utils";
import {
  EMPTY_DRAFT_SYNC_META,
  hasUnsentLocalEdit,
  remotePromptToApply,
  type DraftSyncMeta,
} from "./composerDraftSync.logic";

const DEVICE_ID_KEY = "t3code:device-id:v1";
const META_KEY = "t3code:composer-draft-sync-meta:v1";
const PUSH_DEBOUNCE_MS = 800;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function deviceId(): string {
  const existing = readJson<string | null>(DEVICE_ID_KEY, null);
  if (existing) return existing;
  const created = randomUUID();
  try {
    localStorage.setItem(DEVICE_ID_KEY, JSON.stringify(created));
  } catch {
    // Storage blocked: this session still has a stable id in memory.
  }
  return created;
}

function readMeta(threadId: ThreadId): DraftSyncMeta {
  return readJson<Record<string, DraftSyncMeta>>(META_KEY, {})[threadId] ?? EMPTY_DRAFT_SYNC_META;
}

function writeMeta(threadId: ThreadId, meta: DraftSyncMeta): void {
  try {
    const all = readJson<Record<string, DraftSyncMeta>>(META_KEY, {});
    all[threadId] = meta;
    localStorage.setItem(META_KEY, JSON.stringify(all));
  } catch {
    // The next change retries; losing meta only costs one extra push.
  }
}

/**
 * Keeps a thread's composer text in step with the server so a draft started on a phone shows up on
 * the computer, and the other way round. Text only: attachments stay on the device that added them.
 */
export function useComposerDraftSync(input: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly prompt: string;
  readonly applyPrompt: (prompt: string) => void;
}) {
  const { environmentId, threadId, prompt, applyPrompt } = input;
  const put = useAtomCommand(serverEnvironment.putComposerDraftSync);
  const list = useEnvironmentQuery(
    threadId ? serverEnvironment.composerDraftSyncList({ environmentId, input: {} }) : null,
  );
  const promptRef = useRef(prompt);
  promptRef.current = prompt;
  const applyRef = useRef(applyPrompt);
  applyRef.current = applyPrompt;

  // Pull: apply a newer prompt written by another device.
  const remote: ComposerDraftSyncEntry | undefined = threadId
    ? list.data?.drafts.find((entry) => entry.threadId === threadId)
    : undefined;
  useEffect(() => {
    if (!threadId) return;
    const meta = readMeta(threadId);
    const next = remotePromptToApply({
      local: promptRef.current,
      meta,
      remote,
      deviceId: deviceId(),
    });
    if (!next) return;
    writeMeta(threadId, { updatedAt: next.updatedAt, syncedPrompt: next.prompt });
    applyRef.current(next.prompt);
  }, [threadId, remote]);

  // Push: send local edits after a short pause.
  useEffect(() => {
    if (!threadId) return;
    if (!hasUnsentLocalEdit(prompt, readMeta(threadId))) return;
    const timer = setTimeout(() => {
      const updatedAt = Date.now();
      void put({
        environmentId,
        input: { threadId, prompt, updatedAt, deviceId: deviceId() },
      }).then((result) => {
        if (result._tag === "Failure") return;
        writeMeta(threadId, { updatedAt, syncedPrompt: prompt });
      });
    }, PUSH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [environmentId, threadId, prompt, put]);
}
