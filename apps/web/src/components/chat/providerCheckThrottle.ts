// A provider check probes its CLI on the server and pushes every provider's status (about 400 KB)
// to the app, which then re-renders most of the page. The model picker checked on every switch
// between chats with different providers, so each provider is checked at most once per window.
export const PROVIDER_CHECK_MIN_GAP_MS = 30_000;
const lastProviderCheckAt = new Map<string, number>();

/** True when the caller may check `key` now. A true answer starts a new window. */
export function claimProviderCheck(key: string, nowMs: number): boolean {
  const last = lastProviderCheckAt.get(key);
  if (last !== undefined && nowMs - last < PROVIDER_CHECK_MIN_GAP_MS) return false;
  lastProviderCheckAt.set(key, nowMs);
  return true;
}
