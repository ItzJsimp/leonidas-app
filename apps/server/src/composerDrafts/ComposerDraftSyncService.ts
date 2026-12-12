import {
  ComposerDraftSyncError,
  type ComposerDraftSyncEntry,
  type ComposerDraftSyncListResult,
  ThreadId,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

/** Cleared markers older than this are dropped so the table stays small. */
const CLEARED_MARKER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface Row {
  readonly thread_id: string;
  readonly prompt: string;
  readonly updated_at: number;
  readonly device_id: string;
}

const toEntry = (row: Row): ComposerDraftSyncEntry => ({
  threadId: ThreadId.make(row.thread_id),
  prompt: row.prompt,
  updatedAt: row.updated_at,
  deviceId: row.device_id,
});

export class ComposerDraftSyncService extends Context.Service<
  ComposerDraftSyncService,
  {
    readonly list: Effect.Effect<ComposerDraftSyncListResult, ComposerDraftSyncError>;
    /** Last write wins by `updatedAt`. Returns the entry that is stored afterward. */
    readonly put: (
      input: ComposerDraftSyncEntry,
    ) => Effect.Effect<ComposerDraftSyncEntry, ComposerDraftSyncError>;
  }
>()("t3/composerDrafts/ComposerDraftSyncService") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const fail = (cause: unknown) =>
    new ComposerDraftSyncError({
      message: cause instanceof Error ? cause.message : "Draft sync storage failed.",
    });

  const list = Effect.gen(function* () {
    const rows =
      yield* sql<Row>`SELECT thread_id, prompt, updated_at, device_id FROM composer_draft_sync`;
    return { drafts: rows.map(toEntry) };
  }).pipe(Effect.mapError(fail));

  const put = (input: ComposerDraftSyncEntry) =>
    Effect.gen(function* () {
      yield* sql`INSERT INTO composer_draft_sync (thread_id, prompt, updated_at, device_id)
        VALUES (${input.threadId}, ${input.prompt}, ${input.updatedAt}, ${input.deviceId})
        ON CONFLICT(thread_id) DO UPDATE SET
          prompt = excluded.prompt, updated_at = excluded.updated_at, device_id = excluded.device_id
        WHERE excluded.updated_at > composer_draft_sync.updated_at`;
      const cutoff = (yield* Clock.currentTimeMillis) - CLEARED_MARKER_TTL_MS;
      yield* sql`DELETE FROM composer_draft_sync WHERE prompt = '' AND updated_at < ${cutoff}`;
      const rows = yield* sql<Row>`SELECT thread_id, prompt, updated_at, device_id
        FROM composer_draft_sync WHERE thread_id = ${input.threadId}`;
      const row = rows[0];
      // The cleanup may remove an old cleared marker; echo the input then.
      return row ? toEntry(row) : input;
    }).pipe(Effect.mapError(fail));

  return { list, put };
});

export const layer = Layer.effect(ComposerDraftSyncService, make);
