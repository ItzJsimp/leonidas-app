import {
  type ThreadBlockCopies,
  ThreadBlockCopyError,
  type ThreadBlockCopyRecordInput,
  type ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

export class ThreadBlockCopyRepository extends Context.Service<
  ThreadBlockCopyRepository,
  {
    readonly record: (
      input: ThreadBlockCopyRecordInput,
    ) => Effect.Effect<void, ThreadBlockCopyError>;
    /** The thread's counts now, then again after each copy recorded in it. */
    readonly subscribe: (
      threadId: ThreadId,
    ) => Stream.Stream<ThreadBlockCopies, ThreadBlockCopyError>;
  }
>()("t3/persistence/ThreadBlockCopies/ThreadBlockCopyRepository") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const changes = yield* PubSub.unbounded<ThreadId>();

  const list = (threadId: ThreadId) =>
    sql<ThreadBlockCopies[number]>`
      SELECT block_hash AS "hash", copy_count AS "count", last_copied_at AS "lastCopiedAt"
      FROM thread_block_copies WHERE thread_id = ${threadId}
    `.pipe(
      Effect.mapError(
        (cause) => new ThreadBlockCopyError({ message: "Could not read copy counts.", cause }),
      ),
    );

  return ThreadBlockCopyRepository.of({
    record: ({ threadId, hash }) =>
      DateTime.now.pipe(
        Effect.flatMap(
          (now) => sql`
            INSERT INTO thread_block_copies (thread_id, block_hash, copy_count, last_copied_at)
            VALUES (${threadId}, ${hash}, 1, ${DateTime.formatIso(now)})
            ON CONFLICT (thread_id, block_hash)
            DO UPDATE SET copy_count = copy_count + 1, last_copied_at = excluded.last_copied_at
          `,
        ),
        Effect.mapError(
          (cause) => new ThreadBlockCopyError({ message: "Could not save the copy count.", cause }),
        ),
        Effect.andThen(PubSub.publish(changes, threadId)),
        Effect.asVoid,
      ),
    subscribe: (threadId) =>
      Stream.unwrap(
        Effect.gen(function* () {
          // Subscribe before the snapshot so a copy between the two is not lost.
          const subscription = yield* PubSub.subscribe(changes);
          return Stream.concat(
            Stream.fromEffect(list(threadId)),
            Stream.fromSubscription(subscription).pipe(
              Stream.filter((changed) => changed === threadId),
              Stream.mapEffect(() => list(threadId)),
            ),
          );
        }),
      ),
  });
});

export const layer = Layer.effect(ThreadBlockCopyRepository, make);
