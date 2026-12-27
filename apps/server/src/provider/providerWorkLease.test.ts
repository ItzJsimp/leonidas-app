// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { machineHasWork, workLease } from "./providerWorkLease.ts";

it.live("shows a lease to other servers while it is held, and not after", () =>
  Effect.gen(function* () {
    const root = yield* Effect.acquireRelease(
      Effect.promise(() => NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "work-lease-"))),
      (path) => Effect.promise(() => NodeFSP.rm(path, { recursive: true, force: true })),
    );
    const directory = NodePath.join(root, "leases");
    expect(yield* machineHasWork(directory)).toBe(false);
    yield* workLease(directory).pipe(
      Effect.andThen(machineHasWork(directory)),
      Effect.tap((busy) => Effect.sync(() => expect(busy).toBe(true))),
      Effect.scoped,
    );
    expect(yield* machineHasWork(directory)).toBe(false);
  }),
);
