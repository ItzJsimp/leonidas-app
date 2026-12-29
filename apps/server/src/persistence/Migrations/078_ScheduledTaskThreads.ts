import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Marks chats that a scheduled task created before the thread recorded it. The first message
// decides: a task that only posts into an existing chat leaves that chat alone.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    WITH first_messages AS (
      SELECT thread_id, json_extract(payload_json, '$.scheduledTaskId') AS task_id,
        MIN(created_at || message_id)
      FROM orchestration_v2_projection_messages
      GROUP BY thread_id
    )
    UPDATE orchestration_v2_projection_threads AS thread
    SET payload_json = json_set(thread.payload_json, '$.scheduledTaskId', first_messages.task_id)
    FROM first_messages
    WHERE first_messages.thread_id = thread.thread_id AND first_messages.task_id IS NOT NULL
  `;
});
