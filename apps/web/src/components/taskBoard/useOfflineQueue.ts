import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

import { enqueueEdit, replayAll, type QueuedEdit, type ReplayOutcome } from "./offlineQueue.logic";

const RETRY_MS = 5_000;

/**
 * Edits that could not reach the server, in the order they were made. They are sent again every
 * few seconds, when the browser reports it is back online, and when the user asks. The list lives
 * in memory only: a reload drops it, and the banner says the changes are not saved yet.
 */
export function useOfflineQueue(
  replay: (edit: QueuedEdit, written: Set<string>) => Promise<ReplayOutcome>,
  onSettled: () => void,
) {
  const [queue, setQueue] = useState<ReadonlyArray<QueuedEdit>>([]);
  const [retrying, setRetrying] = useState(false);
  const busy = useRef(false);

  // Edits queued while a pass ran stay; the ones it finished with go.
  const finish = (pending: ReadonlyArray<QueuedEdit>, kept: ReadonlySet<QueuedEdit>) => {
    setQueue((current) => current.filter((edit) => !pending.includes(edit) || kept.has(edit)));
    busy.current = false;
    setRetrying(false);
    onSettled();
  };

  const retryNow = useStableCallback(() => {
    if (busy.current || queue.length === 0) return Promise.resolve();
    busy.current = true;
    setRetrying(true);
    const pending = queue;
    return replayAll(pending, replay).then(
      (kept) => finish(pending, kept),
      () => finish(pending, new Set(pending)),
    );
  });

  const waiting = queue.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => void retryNow(), RETRY_MS);
    const onOnline = () => void retryNow();
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [waiting, retryNow]);

  // One identity for the life of the page, so the edit handlers that call it never change.
  const enqueue = useStableCallback((edit: QueuedEdit) =>
    setQueue((current) => enqueueEdit(current, edit)),
  );

  return {
    queue,
    retrying,
    enqueue,
    retryNow: () => void retryNow(),
    discard: () => setQueue([]),
  };
}
