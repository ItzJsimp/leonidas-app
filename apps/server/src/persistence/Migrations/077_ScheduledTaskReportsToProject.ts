import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Automations saved before this column report nowhere new, so the default is off. */
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const columns = yield* sql<{ readonly name: string }>`PRAGMA table_info(scheduled_tasks)`;

  if (!columns.some((column) => column.name === "reports_to_project")) {
    yield* sql`
      ALTER TABLE scheduled_tasks ADD COLUMN reports_to_project INTEGER NOT NULL DEFAULT 0
    `;
  }
});
