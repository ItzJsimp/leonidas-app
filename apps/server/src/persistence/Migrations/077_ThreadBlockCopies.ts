import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Copy counts of agent reply blocks, keyed by a fingerprint of the block text.
// No foreign key, like thread_digests: ThreadDigestRepository.remove deletes rows with the thread.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE thread_block_copies (
    thread_id TEXT NOT NULL,
    block_hash TEXT NOT NULL,
    copy_count INTEGER NOT NULL,
    last_copied_at TEXT NOT NULL,
    PRIMARY KEY (thread_id, block_hash)
  ) WITHOUT ROWID`;
});
