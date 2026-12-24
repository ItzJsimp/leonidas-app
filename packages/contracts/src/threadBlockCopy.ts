import * as Schema from "effect/Schema";

import { IsoDateTime, PositiveInt, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** Fingerprint of a copied reply block. The block text itself is never stored. */
export const ThreadBlockHash = TrimmedNonEmptyString.check(Schema.isMaxLength(64));

export const ThreadBlockCopy = Schema.Struct({
  hash: ThreadBlockHash,
  count: PositiveInt,
  lastCopiedAt: IsoDateTime,
});
export type ThreadBlockCopy = typeof ThreadBlockCopy.Type;

export const ThreadBlockCopies = Schema.Array(ThreadBlockCopy);
export type ThreadBlockCopies = typeof ThreadBlockCopies.Type;

export const ThreadBlockCopiesInput = Schema.Struct({ threadId: ThreadId });
export const ThreadBlockCopyRecordInput = Schema.Struct({
  threadId: ThreadId,
  hash: ThreadBlockHash,
});
export type ThreadBlockCopyRecordInput = typeof ThreadBlockCopyRecordInput.Type;

export class ThreadBlockCopyError extends Schema.TaggedError<ThreadBlockCopyError>()(
  "ThreadBlockCopyError",
  { message: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {}
