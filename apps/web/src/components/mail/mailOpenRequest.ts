/** A conversation a notification asked to open. The Mail tab takes it when it mounts or is open. */
export interface MailOpenRequest {
  readonly mailbox: string;
  readonly threadId: string;
}

let pending: MailOpenRequest | null = null;
const listeners = new Set<() => void>();

export function requestMailOpen(request: MailOpenRequest): void {
  pending = request;
  for (const listener of listeners) listener();
}

/** Returns the waiting request once, then forgets it. */
export function takeMailOpenRequest(): MailOpenRequest | null {
  const request = pending;
  pending = null;
  return request;
}

export function onMailOpenRequest(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
