// @effect-diagnostics nodeBuiltinImport:off - Work leases coordinate Node server processes.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { check, lock } from "proper-lockfile";

const STALE_MS = 60_000;

class ProviderWorkLeaseError extends Schema.TaggedError<ProviderWorkLeaseError>()(
  "ProviderWorkLeaseError",
  { cause: Schema.Defect() },
) {}

/** One folder for every Leonidas server of this user, because they can run the same AI tools. */
const leaseDirectory = () => NodePath.join(NodeOS.homedir(), ".t3", "provider-work");

/**
 * Held while this server may use an AI tool, so other servers on this computer do not update it.
 * `lost` ends when the lease is lost, as after a sleep longer than its stale window.
 */
export const workLease = Effect.fn("providerWorkLease.workLease")(function* (
  directory = leaseDirectory(),
) {
  let onLost = () => {};
  const lost = new Promise<void>((resolve) => {
    onLost = resolve;
  });
  yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: async () => {
        await NodeFSP.mkdir(directory, { recursive: true });
        return await lock(NodePath.join(directory, NodeCrypto.randomUUID()), {
          realpath: false,
          stale: STALE_MS,
          update: 10_000,
          onCompromised: () => onLost(),
        });
      },
      catch: (cause) => new ProviderWorkLeaseError({ cause }),
    }),
    (release) => Effect.promise(() => release().catch(() => undefined)),
  );
  return { lost: Effect.promise(() => lost) };
});

/** Whether any server on this computer holds a live lease. An unreadable lease counts as work. */
export const machineHasWork = (directory = leaseDirectory()): Effect.Effect<boolean> =>
  Effect.promise(async () => {
    const names = await NodeFSP.readdir(directory).catch((cause: { readonly code?: unknown }) =>
      cause.code === "ENOENT" ? [] : null,
    );
    if (names === null) return true;
    const live = await Promise.all(
      names.map((name) =>
        check(NodePath.join(directory, name.replace(/\.lock$/, "")), {
          realpath: false,
          stale: STALE_MS,
        }).catch(() => true),
      ),
    );
    return live.includes(true);
  });
