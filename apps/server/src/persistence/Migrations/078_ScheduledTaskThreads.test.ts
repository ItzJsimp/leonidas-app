import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

it.layer(NodeSqliteClient.layer({ filename: ":memory:" }))("078_ScheduledTaskThreads", (it) => {
  it.effect("marks only chats whose first message came from a scheduled task", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 77 });
      const at = (second: number) => `2026-01-01T00:00:0${second}.000Z`;
      const thread = (id: string) => sql`
        INSERT INTO orchestration_v2_projection_threads (
          thread_id, project_id, title, default_provider, provider_instance_id, runtime_mode,
          interaction_mode, created_at, updated_at, payload_json
        ) VALUES (${id}, 'p', ${id}, 'codex', 'codex', 'full-access', 'default', ${at(0)}, ${at(0)}, '{}')
      `;
      const message = (threadId: string, second: number, payload: string) => sql`
        INSERT INTO orchestration_v2_projection_messages (
          message_id, thread_id, role, streaming, created_at, updated_at, payload_json
        ) VALUES (${`${threadId}-${second}`}, ${threadId}, 'user', 0, ${at(second)}, ${at(second)}, ${payload})
      `;
      yield* thread("run");
      yield* message("run", 1, '{"scheduledTaskId":"task-1"}');
      yield* message("run", 2, "{}");
      yield* thread("chat");
      yield* message("chat", 1, "{}");
      yield* message("chat", 2, '{"scheduledTaskId":"task-2"}');

      yield* runMigrations({ toMigrationInclusive: 78 });

      assert.deepEqual(
        yield* sql`SELECT thread_id AS id, json_extract(payload_json, '$.scheduledTaskId') AS task
          FROM orchestration_v2_projection_threads ORDER BY thread_id`,
        [
          { id: "chat", task: null },
          { id: "run", task: "task-1" },
        ],
      );
    }),
  );
});
