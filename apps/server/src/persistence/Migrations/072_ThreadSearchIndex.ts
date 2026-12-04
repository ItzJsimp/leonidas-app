import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Full-text index over finished user and assistant messages. The trigram
// tokenizer keeps the old substring behavior ("auth" finds "authentication",
// "Sidebar" finds "SidebarThreadRow") and ranks with bm25. Streaming messages
// are skipped: they change on every chunk and are indexed once they finish.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE VIRTUAL TABLE orchestration_v2_message_search
    USING fts5(text, tokenize = 'trigram')
  `;
  yield* sql`
    CREATE TRIGGER orchestration_v2_message_search_insert
    AFTER INSERT ON orchestration_v2_projection_messages
    WHEN NEW.streaming = 0 AND NEW.role IN ('user', 'assistant')
    BEGIN
      INSERT INTO orchestration_v2_message_search (rowid, text)
      VALUES (NEW.rowid, json_extract(NEW.payload_json, '$.text'));
    END
  `;
  yield* sql`
    CREATE TRIGGER orchestration_v2_message_search_update
    AFTER UPDATE ON orchestration_v2_projection_messages
    BEGIN
      DELETE FROM orchestration_v2_message_search WHERE rowid = OLD.rowid;
      INSERT INTO orchestration_v2_message_search (rowid, text)
      SELECT NEW.rowid, json_extract(NEW.payload_json, '$.text')
      WHERE NEW.streaming = 0 AND NEW.role IN ('user', 'assistant');
    END
  `;
  yield* sql`
    CREATE TRIGGER orchestration_v2_message_search_delete
    AFTER DELETE ON orchestration_v2_projection_messages
    BEGIN
      DELETE FROM orchestration_v2_message_search WHERE rowid = OLD.rowid;
    END
  `;
  yield* sql`
    INSERT INTO orchestration_v2_message_search (rowid, text)
    SELECT rowid, json_extract(payload_json, '$.text')
    FROM orchestration_v2_projection_messages
    WHERE streaming = 0 AND role IN ('user', 'assistant')
  `;
});
