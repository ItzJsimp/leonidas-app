import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Failed runs in a row, and the one run whose ending is not read yet (its chat and first message). */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const columns = yield* sql<{ readonly name: string }>`PRAGMA table_info(scheduled_tasks)`;
  const has = (name: string) => columns.some((column) => column.name === name);

  if (!has("consecutive_failures")) {
    yield* sql`
      ALTER TABLE scheduled_tasks ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0
    `;
  }
  if (!has("open_run_thread_id")) {
    yield* sql`ALTER TABLE scheduled_tasks ADD COLUMN open_run_thread_id TEXT`;
  }
  if (!has("open_run_message_id")) {
    yield* sql`ALTER TABLE scheduled_tasks ADD COLUMN open_run_message_id TEXT`;
  }
});
