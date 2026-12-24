import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { PersistenceSqlError } from "./Errors.ts";

export interface ThreadDigestRow {
  readonly threadId: string;
  /** The last run ordinal folded into the digest. */
  readonly upToRunOrdinal: number;
  readonly text: string;
  readonly stateJson: string;
  readonly engine: string;
  readonly model: string;
  readonly updatedAt: string;
}

export interface ThreadDeepNotesRow {
  readonly threadId: string;
  /** The last run ordinal the handoff covered. */
  readonly upToRunOrdinal: number;
  readonly text: string;
  readonly createdAt: string;
}

/** The engine of a digest row that the agent wrote from a warm-cache brief turn. */
export const EARLY_SAVE_ENGINE = "agent-early-save";

export class ThreadDigestRepository extends Context.Service<
  ThreadDigestRepository,
  {
    readonly get: (
      threadId: string,
    ) => Effect.Effect<Option.Option<ThreadDigestRow>, PersistenceSqlError>;
    readonly put: (row: ThreadDigestRow) => Effect.Effect<void, PersistenceSqlError>;
    readonly remove: (threadId: string) => Effect.Effect<void, PersistenceSqlError>;
    readonly putDeepNotes: (row: ThreadDeepNotesRow) => Effect.Effect<void, PersistenceSqlError>;
    /** Oldest first. */
    readonly listDeepNotes: (
      threadId: string,
    ) => Effect.Effect<ReadonlyArray<ThreadDeepNotesRow>, PersistenceSqlError>;
  }
>()("t3/persistence/ThreadDigests/ThreadDigestRepository") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const failed = (operation: string) => (cause: unknown) =>
    new PersistenceSqlError({ operation, cause });

  return ThreadDigestRepository.of({
    get: (threadId) =>
      sql<{
        readonly threadId: string;
        readonly upToRunOrdinal: number;
        readonly text: string;
        readonly stateJson: string;
        readonly engine: string;
        readonly model: string;
        readonly updatedAt: string;
      }>`
        SELECT thread_id AS "threadId", up_to_run_ordinal AS "upToRunOrdinal",
               digest_text AS "text", state_json AS "stateJson", engine, model,
               updated_at AS "updatedAt"
        FROM thread_digests WHERE thread_id = ${threadId}
      `.pipe(
        Effect.map((rows) => Option.fromNullishOr(rows[0])),
        Effect.mapError(failed("getThreadDigest")),
      ),
    put: (row) =>
      sql`
        INSERT INTO thread_digests
          (thread_id, up_to_run_ordinal, digest_text, state_json, engine, model, updated_at)
        VALUES (${row.threadId}, ${row.upToRunOrdinal}, ${row.text}, ${row.stateJson},
                ${row.engine}, ${row.model}, ${row.updatedAt})
        ON CONFLICT (thread_id) DO UPDATE SET
          up_to_run_ordinal = excluded.up_to_run_ordinal,
          digest_text = excluded.digest_text,
          state_json = excluded.state_json,
          engine = excluded.engine,
          model = excluded.model,
          updated_at = excluded.updated_at
      `.pipe(Effect.mapError(failed("putThreadDigest")), Effect.asVoid),
    remove: (threadId) =>
      sql`DELETE FROM thread_digests WHERE thread_id = ${threadId}`.pipe(
        Effect.andThen(sql`DELETE FROM thread_deep_notes WHERE thread_id = ${threadId}`),
        Effect.andThen(sql`DELETE FROM thread_block_copies WHERE thread_id = ${threadId}`),
        Effect.mapError(failed("removeThreadDigest")),
        Effect.asVoid,
      ),
    putDeepNotes: (row) =>
      sql`
        INSERT INTO thread_deep_notes (thread_id, up_to_run_ordinal, notes_text, created_at)
        VALUES (${row.threadId}, ${row.upToRunOrdinal}, ${row.text}, ${row.createdAt})
        ON CONFLICT (thread_id, up_to_run_ordinal) DO UPDATE SET
          notes_text = excluded.notes_text, created_at = excluded.created_at
      `.pipe(Effect.mapError(failed("putThreadDeepNotes")), Effect.asVoid),
    listDeepNotes: (threadId) =>
      sql<ThreadDeepNotesRow>`
        SELECT thread_id AS "threadId", up_to_run_ordinal AS "upToRunOrdinal",
               notes_text AS "text", created_at AS "createdAt"
        FROM thread_deep_notes WHERE thread_id = ${threadId} ORDER BY up_to_run_ordinal
      `.pipe(Effect.mapError(failed("listThreadDeepNotes"))),
  });
});

export const layer = Layer.effect(ThreadDigestRepository, make);
