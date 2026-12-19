import { assert, describe, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { runMigrations } from "./Migrations.ts";
import * as ThreadDigests from "./ThreadDigests.ts";

const sqlite = NodeSqliteClient.layer({ filename: ":memory:" });
const layer = ThreadDigests.layer.pipe(Layer.provideMerge(sqlite));

const row = (text: string, upToRunOrdinal: number): ThreadDigests.ThreadDigestRow => ({
  threadId: "thread-1",
  upToRunOrdinal,
  text,
  stateJson: "{}",
  engine: "openrouter",
  model: "openrouter/free",
  updatedAt: "2026-12-04T00:00:00.000Z",
});

describe("ThreadDigestRepository", () => {
  it.effect("stores, replaces and removes one digest per thread", () =>
    Effect.gen(function* () {
      yield* runMigrations();
      const digests = yield* ThreadDigests.ThreadDigestRepository;
      assert.isTrue(Option.isNone(yield* digests.get("thread-1")));
      yield* digests.put(row("first", 1));
      yield* digests.put(row("second", 2));
      const stored = yield* digests.get("thread-1");
      assert.deepStrictEqual(Option.getOrNull(stored), row("second", 2));
      yield* digests.remove("thread-1");
      assert.isTrue(Option.isNone(yield* digests.get("thread-1")));
    }).pipe(Effect.provide(layer)),
  );

  it.effect(
    "keeps one deep-notes row per handoff, oldest first, and removes them with the thread",
    () =>
      Effect.gen(function* () {
        yield* runMigrations();
        const digests = yield* ThreadDigests.ThreadDigestRepository;
        const notes = (upToRunOrdinal: number, text: string) => ({
          threadId: "thread-1",
          upToRunOrdinal,
          text,
          createdAt: "2026-12-04T00:00:00.000Z",
        });
        yield* digests.putDeepNotes(notes(4, "later"));
        yield* digests.putDeepNotes(notes(2, "first"));
        yield* digests.putDeepNotes(notes(2, "first, replaced"));
        assert.deepStrictEqual(
          (yield* digests.listDeepNotes("thread-1")).map((found) => found.text),
          ["first, replaced", "later"],
        );
        yield* digests.remove("thread-1");
        assert.deepStrictEqual(yield* digests.listDeepNotes("thread-1"), []);
      }).pipe(Effect.provide(layer)),
  );
});
