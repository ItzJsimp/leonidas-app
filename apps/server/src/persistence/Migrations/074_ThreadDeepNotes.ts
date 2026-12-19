import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Deep notes of each handoff, one row per handoff. Server only: they never reach the timeline.
// No foreign key, like thread_digests: the digest service removes rows with the thread.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE thread_deep_notes (
    thread_id TEXT NOT NULL,
    up_to_run_ordinal INTEGER NOT NULL,
    notes_text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (thread_id, up_to_run_ordinal)
  )`;
});
