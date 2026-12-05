import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// One rolling digest per thread. No foreign key: thread projections are rebuilt from events, and
// the digest service removes a row when its thread is deleted.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE thread_digests (
    thread_id TEXT PRIMARY KEY,
    up_to_run_ordinal INTEGER NOT NULL,
    digest_text TEXT NOT NULL,
    state_json TEXT NOT NULL DEFAULT '{}',
    engine TEXT NOT NULL,
    model TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`;
});
