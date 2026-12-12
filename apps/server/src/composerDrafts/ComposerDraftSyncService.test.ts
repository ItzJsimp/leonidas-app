import { assert, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Sqlite from "../persistence/Sqlite.ts";
import * as ComposerDraftSync from "./ComposerDraftSyncService.ts";

const layer = ComposerDraftSync.layer.pipe(Layer.provideMerge(Sqlite.layerMemory));
const entry = (prompt: string, updatedAt: number, deviceId: string) => ({
  threadId: ThreadId.make("thread-1"),
  prompt,
  updatedAt,
  deviceId,
});
const NOW = Date.now();

it.effect("keeps the newest write and ignores a stale one", () =>
  Effect.gen(function* () {
    const service = yield* ComposerDraftSync.ComposerDraftSyncService;
    yield* service.put(entry("from phone", NOW, "phone"));
    const stale = yield* service.put(entry("old desktop text", NOW - 5_000, "desktop"));
    assert.equal(stale.prompt, "from phone");
    const newer = yield* service.put(entry("desktop edit", NOW + 5_000, "desktop"));
    assert.equal(newer.deviceId, "desktop");
    const listed = yield* service.list;
    assert.deepEqual(
      listed.drafts.map((draft) => draft.prompt),
      ["desktop edit"],
    );
  }).pipe(Effect.provide(layer)),
);

it.effect("keeps a cleared marker so a clear reaches other devices", () =>
  Effect.gen(function* () {
    const service = yield* ComposerDraftSync.ComposerDraftSyncService;
    yield* service.put(entry("text", NOW, "phone"));
    yield* service.put(entry("", NOW + 1_000, "desktop"));
    const listed = yield* service.list;
    assert.equal(listed.drafts.length, 1);
    assert.equal(listed.drafts[0]?.prompt, "");
  }).pipe(Effect.provide(layer)),
);
