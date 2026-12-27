import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { layerMemory } from "./Sqlite.ts";
import { ThreadBlockCopyRepository, layer } from "./ThreadBlockCopies.ts";
import * as ThreadDigests from "./ThreadDigests.ts";

const testLayer = it.layer(
  Layer.mergeAll(layer, ThreadDigests.layer).pipe(
    Layer.provideMerge(layerMemory),
    Layer.provide(NodeServices.layer),
  ),
);

testLayer("ThreadBlockCopies", (it) => {
  it.effect("counts copies of the same block per thread", () =>
    Effect.gen(function* () {
      const copies = yield* ThreadBlockCopyRepository;
      const threadId = ThreadId.make("thread-a");
      yield* copies.record({ threadId, hash: "abc:3" });
      yield* copies.record({ threadId, hash: "abc:3" });
      yield* copies.record({ threadId: ThreadId.make("thread-b"), hash: "abc:3" });

      const [rows] = yield* copies.subscribe(threadId).pipe(Stream.take(1), Stream.runCollect);
      assert.deepEqual(
        rows?.map((row) => [row.hash, row.count]),
        [["abc:3", 2]],
      );
    }),
  );

  it.effect("drops the counts with the thread", () =>
    Effect.gen(function* () {
      const copies = yield* ThreadBlockCopyRepository;
      const digests = yield* ThreadDigests.ThreadDigestRepository;
      const threadId = ThreadId.make("thread-removed");
      yield* copies.record({ threadId, hash: "abc:3" });
      yield* digests.remove(threadId);

      const [rows] = yield* copies.subscribe(threadId).pipe(Stream.take(1), Stream.runCollect);
      assert.deepEqual(rows, []);
    }),
  );
});
