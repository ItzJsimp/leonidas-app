// @effect-diagnostics nodeBuiltinImport:off preferSchemaOverJson:off - A synchronous hash of JSON text that is never parsed.
import * as NodeCrypto from "node:crypto";
import * as NodeUtil from "node:util";

import type { TaskBoardWorkspaceReply, TaskBoardWorkspaceSnapshot } from "@t3tools/contracts";

/** Boards kept for comparison. A dropped one only costs one more hash. */
const KEPT_SCOPES = 32;

/**
 * Answers "unchanged" when the client already holds this board. The version is a hash of the
 * content, so it survives a server restart. Each read builds new card objects around the same
 * cached text, so comparing with the last board is far cheaper than hashing it again.
 */
export function makeWorkspaceVersioner() {
  const seen = new Map<string, { readonly body: object; readonly version: string }>();
  return (
    request: {
      readonly workspaceId?: string | undefined;
      readonly projectId?: string | undefined;
      readonly threadId?: string | undefined;
      readonly knownVersion?: string | undefined;
    },
    snapshot: TaskBoardWorkspaceSnapshot,
  ): TaskBoardWorkspaceReply => {
    // An older client never asks, so it pays for no comparison.
    if (request.knownVersion === undefined) return snapshot;
    const { checkedAt: _checkedAt, ...body } = snapshot;
    const scope = JSON.stringify([request.workspaceId, request.projectId, request.threadId]);
    let entry = seen.get(scope);
    if (entry === undefined || !NodeUtil.isDeepStrictEqual(entry.body, body)) {
      const version = NodeCrypto.createHash("sha1").update(JSON.stringify(body)).digest("base64");
      entry = { body, version };
    }
    seen.delete(scope);
    seen.set(scope, entry);
    if (seen.size > KEPT_SCOPES) seen.delete(seen.keys().next().value!);
    return entry.version === request.knownVersion
      ? { unchanged: true, version: entry.version }
      : { ...snapshot, version: entry.version };
  };
}
