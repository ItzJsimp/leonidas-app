import {
  EMPTY_TEACH_STATUS,
  mergeTeachStatus,
  parseTeachStatus,
  sameTeachStatus,
  type TeachStatus,
  type TeachStatusSyncInput,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as NodeOS from "node:os";

import * as ServerConfig from "../config.ts";

const FILE = "teach-status.json";
const Json = Schema.fromJsonString(Schema.Unknown);

/**
 * Merges the client record with the device file and the AIOS copy, writes the merge back to every
 * copy that differs, and returns it. A missing, broken or unwritable copy is skipped, never an error.
 */
export const syncTeachStatus = Effect.fn("teachStatus.sync")(function* (
  input: TeachStatusSyncInput,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { stateDir } = yield* ServerConfig.ServerConfig;

  const folder = input.aiosFolder?.startsWith("~")
    ? path.join(NodeOS.homedir(), input.aiosFolder.slice(1))
    : input.aiosFolder;
  // The copy goes only into a folder that already exists, so a typo never creates a stray folder.
  const folderExists =
    folder !== null && path.isAbsolute(folder)
      ? yield* fs.exists(folder).pipe(Effect.orElseSucceed(() => false))
      : false;
  const targets = [path.join(stateDir, FILE)];
  if (folder !== null && folderExists) targets.push(path.join(folder, ".leonidas", FILE));

  const read = (file: string) =>
    fs.readFileString(file).pipe(
      Effect.flatMap((text) => Schema.decodeEffect(Json)(text)),
      Effect.map(parseTeachStatus),
      Effect.orElseSucceed((): TeachStatus => EMPTY_TEACH_STATUS),
    );
  const copies = yield* Effect.forEach(targets, read);
  const merged = mergeTeachStatus(input.record, ...copies);

  yield* Effect.forEach(targets, (file, index) =>
    sameTeachStatus(copies[index]!, merged)
      ? Effect.void
      : fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(
          Effect.andThen(Schema.encodeEffect(Json)(merged)),
          Effect.flatMap((text) => fs.writeFileString(file, `${text}\n`)),
          Effect.ignore,
        ),
  );
  return merged;
});
