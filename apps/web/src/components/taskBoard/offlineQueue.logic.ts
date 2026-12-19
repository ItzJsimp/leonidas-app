import { isTransportConnectionErrorMessage } from "@t3tools/client-runtime/errors";

import type { TaskView } from "./taskBoard.logic";
import type { TaskConflict } from "./taskConflict.logic";

/** An edit that could not reach the server, kept to send again when the connection returns. */
export interface QueuedEdit {
  readonly task: TaskView;
  /** The change as first tried, with the version check when it had one. */
  readonly patch: TaskConflict["patch"];
  /** The toast title used if the edit fails for a reason other than the connection. */
  readonly failureTitle: string;
}

/** True when the failure is a lost or missing connection, not a refusal by the server. */
export function isOfflineFailure(error: unknown): boolean {
  const parts: unknown[] = [error];
  if (typeof error === "object" && error !== null) {
    const { message, _tag } = error as { message?: unknown; _tag?: unknown };
    parts.push(message, _tag);
  }
  return parts.some((part) => typeof part === "string" && isTransportConnectionErrorMessage(part));
}

/** Adds an edit to the end of the queue. */
export const enqueueEdit = (
  queue: ReadonlyArray<QueuedEdit>,
  edit: QueuedEdit,
): ReadonlyArray<QueuedEdit> => [...queue, edit];

/**
 * The patch to send for a queued edit. Only the first edit to a card keeps the version check:
 * the ones after it would always look out of date because the first one moved the card on. An
 * edit by item number (Done when) always keeps its check, since sending it over a changed card
 * could hit the wrong item.
 */
export function replayPatch(edit: QueuedEdit, alreadyWritten: ReadonlySet<string>) {
  const byNumber = edit.patch.gates !== undefined || edit.patch.check !== undefined;
  if (byNumber || !alreadyWritten.has(edit.task.id)) return edit.patch;
  const { expectedUpdatedAt: _seen, ...rest } = edit.patch;
  return rest;
}

export const queuedLabel = (count: number) =>
  count === 1
    ? "1 change is waiting for the connection"
    : `${count} changes are waiting for the connection`;

/** What happened when one queued edit was sent again. "offline" keeps it, and stops the pass. */
export type ReplayOutcome = "sent" | "offline" | "handled";

/** Sends the edits in order. Returns the ones to keep: the first that met no connection, and all after it. */
export async function replayAll(
  pending: ReadonlyArray<QueuedEdit>,
  replay: (edit: QueuedEdit, written: Set<string>) => Promise<ReplayOutcome>,
): Promise<ReadonlySet<QueuedEdit>> {
  const written = new Set<string>();
  for (const [index, edit] of pending.entries()) {
    const outcome = await replay(edit, written);
    if (outcome === "offline") return new Set(pending.slice(index));
    if (outcome === "sent") written.add(edit.task.id);
  }
  return new Set();
}
