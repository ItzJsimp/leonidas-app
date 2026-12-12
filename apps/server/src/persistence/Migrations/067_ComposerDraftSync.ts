import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE composer_draft_sync (
    thread_id TEXT PRIMARY KEY, prompt TEXT NOT NULL,
    updated_at INTEGER NOT NULL, device_id TEXT NOT NULL
  )`;
});
