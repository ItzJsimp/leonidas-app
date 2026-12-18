import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { syncTeachStatus } from "./teachStatus.ts";

const done = {
  version: 1 as const,
  items: { tour: { state: "done" as const, at: "2026-01-02T00:00:00Z" } },
};
const empty = { version: 1 as const, items: {} };

const withDirs = <A, E>(
  body: (dirs: {
    baseDir: string;
    aios: string;
  }) => Effect.Effect<A, E, ServerConfig.ServerConfig | FileSystem.FileSystem | Path.Path>,
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "teach-status-" });
    const aios = yield* fs.makeTempDirectoryScoped({ prefix: "teach-aios-" });
    return yield* body({ baseDir, aios }).pipe(
      Effect.provide(ServerConfig.layerTest(process.cwd(), baseDir)),
    );
  }).pipe(Effect.scoped);

it.layer(NodeServices.layer)("teach status", (it) => {
  it.effect(
    "writes the device file and the AIOS copy, and an empty device file reads the copy",
    () =>
      withDirs(({ aios }) =>
        Effect.gen(function* () {
          const { stateDir } = yield* ServerConfig.ServerConfig;
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          yield* syncTeachStatus({ record: done, aiosFolder: aios });
          const copy = path.join(aios, ".leonidas", "teach-status.json");
          assert.isTrue(yield* fs.exists(copy));
          // The device file is lost: the copy still says the tour is done.
          yield* fs.remove(path.join(stateDir, "teach-status.json"));
          const merged = yield* syncTeachStatus({ record: empty, aiosFolder: aios });
          assert.strictEqual(merged.items.tour?.state, "done");
          assert.isTrue(yield* fs.exists(path.join(stateDir, "teach-status.json")));
        }),
      ),
  );

  it.effect("skips a missing folder and ignores a broken file", () =>
    withDirs(({ baseDir }) =>
      Effect.gen(function* () {
        const { stateDir } = yield* ServerConfig.ServerConfig;
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        yield* fs.writeFileString(path.join(stateDir, "teach-status.json"), "{not json");
        const merged = yield* syncTeachStatus({
          record: done,
          aiosFolder: path.join(baseDir, "nope"),
        });
        assert.strictEqual(merged.items.tour?.state, "done");
        assert.isFalse(yield* fs.exists(path.join(baseDir, "nope")));
      }),
    ),
  );
});
