import * as Schema from "effect/Schema";
import { ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const COMPOSER_DRAFT_SYNC_MAX_LENGTH = 100_000;

/** One synced prompt per thread. An empty prompt is a kept "cleared" marker so a clear reaches other devices. */
export const ComposerDraftSyncEntry = Schema.Struct({
  threadId: ThreadId,
  prompt: Schema.String.check(Schema.isMaxLength(COMPOSER_DRAFT_SYNC_MAX_LENGTH)),
  /** Client clock in epoch milliseconds. The newest value wins. */
  updatedAt: Schema.Number.check(Schema.isInt()),
  deviceId: TrimmedNonEmptyString.check(Schema.isMaxLength(128)),
});
export type ComposerDraftSyncEntry = typeof ComposerDraftSyncEntry.Type;

export const ComposerDraftSyncListInput = Schema.Struct({});
export type ComposerDraftSyncListInput = typeof ComposerDraftSyncListInput.Type;

export const ComposerDraftSyncListResult = Schema.Struct({
  drafts: Schema.Array(ComposerDraftSyncEntry),
});
export type ComposerDraftSyncListResult = typeof ComposerDraftSyncListResult.Type;

export class ComposerDraftSyncError extends Schema.TaggedError<ComposerDraftSyncError>()(
  "ComposerDraftSyncError",
  { message: Schema.String },
) {}
