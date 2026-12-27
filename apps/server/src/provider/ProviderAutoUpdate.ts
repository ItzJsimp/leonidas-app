import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as KeepAwake from "../background/KeepAwake.ts";
import * as ServerConfig from "../config.ts";
import { DEFAULT_IDLE_TIMEOUT_MS } from "../orchestration-v2/ProviderSessionManager.ts";
import { forkParked } from "../serverActivation.ts";
import * as Settings from "../serverSettings.ts";
import * as ProviderMaintenanceRunner from "./providerMaintenanceRunner.ts";
import * as ProviderRegistry from "./ProviderRegistry.ts";
import { machineHasWork, workLease } from "./providerWorkLease.ts";

const DAY_MS = 86_400_000;
// An idle session keeps its AI tool open. Windows cannot replace an open file, so an update waits
// until the last session had time to close.
const WORK_GRACE = Duration.millis(DEFAULT_IDLE_TIMEOUT_MS + 60_000);

/** Per installation: its latest release, when it may next be installed, and the tries so far. */
const SeenReleases = Schema.Record(
  Schema.String,
  Schema.Struct({ version: Schema.String, installAt: Schema.Number, attempts: Schema.Number }),
);
export type SeenReleases = typeof SeenReleases.Type;
const SeenReleasesJson = Schema.fromJsonString(SeenReleases);
const decodeSeen = Schema.decodeUnknownEffect(SeenReleasesJson);
const encodeSeen = Schema.encodeEffect(SeenReleasesJson);

/** One pass over the AI tools. Returns the releases to remember for the next pass. */
export const sweep = Effect.fn("ProviderAutoUpdate.sweep")(function* (
  machineBusy: Effect.Effect<boolean>,
  seen: SeenReleases,
) {
  const settings = yield* Settings.ServerSettingsService;
  const isEligible = Effect.gen(function* () {
    const current = yield* settings.getSettings;
    return (
      current.autoUpdateProviders && current.enableProviderUpdateChecks && !(yield* machineBusy)
    );
  }).pipe(Effect.orElseSucceed(() => false));
  if (!(yield* isEligible)) return seen;
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const runner = yield* ProviderMaintenanceRunner.ProviderMaintenanceRunner;
  const now = yield* Clock.currentTimeMillis;
  const releases: Record<string, SeenReleases[string]> = { ...seen };
  for (const { instanceId } of yield* registry.refresh()) {
    // Read again: an update earlier in this pass can cover this account too.
    const next = (yield* registry.getProviders).find((p) => p.instanceId === instanceId);
    const latest = next?.versionAdvisory?.latestVersion;
    if (
      !next?.enabled ||
      next.versionAdvisory?.status !== "behind_latest" ||
      !next.versionAdvisory.canUpdate ||
      !latest
    )
      continue;
    const { update } = yield* registry.getProviderMaintenanceCapabilitiesForInstance(
      instanceId,
      next.driver,
    );
    if (!update) continue;
    // Accounts that share one installed tool share its record.
    const installation = [next.driver, update.executable, ...update.args].join(" ");
    // A release must stay the latest for a day, so one that is pulled in that time is never
    // installed. A failed install is tried once more, a day later.
    let release = releases[installation];
    if (release?.version !== latest) {
      release = { version: latest, installAt: now + DAY_MS, attempts: 0 };
      releases[installation] = release;
    }
    if (now < release.installAt || release.attempts >= 2) continue;
    if (!(yield* isEligible)) break;
    const finishedAt = next.updateState?.finishedAt;
    yield* runner
      .updateProvider({
        provider: next.driver,
        instanceId,
        // Only the release that waited out its day.
        canStart: (version) =>
          version === null || version.replace(/^v/, "") === latest.replace(/^v/, "")
            ? isEligible
            : Effect.succeed(false),
      })
      .pipe(Effect.ignore);
    // A dropped update puts the old state back, so only a finished one counts as a try.
    const after = (yield* registry.getProviders).find((p) => p.instanceId === instanceId);
    if (after?.updateState?.finishedAt !== finishedAt)
      releases[installation] = {
        version: latest,
        installAt: now + DAY_MS,
        attempts: release.attempts + 1,
      };
  }
  return releases;
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { stateDir } = yield* ServerConfig.ServerConfig;
    // Kept on disk: the app can restart many times inside the one-day wait.
    const filePath = path.join(stateDir, "provider-auto-update.json");

    // Every server publishes its work, also when its own automatic updates are off.
    yield* forkParked(
      KeepAwake.holdWhileWanted(
        yield* KeepAwake.activeWork({ toolInUse: true }),
        Effect.scoped(Effect.flatMap(workLease(), ({ lost }) => lost)).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Could not hold the provider work lease", { cause }).pipe(
              Effect.andThen(Effect.sleep("1 minute")),
            ),
          ),
          Effect.forever,
        ),
        WORK_GRACE,
      ),
    );

    const pass = Effect.gen(function* () {
      const seen = yield* fileSystem.readFileString(filePath).pipe(
        Effect.flatMap(decodeSeen),
        Effect.orElseSucceed((): SeenReleases => ({})),
      );
      const next = yield* sweep(machineHasWork(), seen);
      if (next !== seen)
        yield* writeFileStringAtomically({ filePath, contents: yield* encodeSeen(next) });
    }).pipe(
      Effect.catchCause((cause) => Effect.logWarning("Provider auto-update failed", { cause })),
    );
    // The first pass waits for the provider checks at startup.
    yield* forkParked(
      Effect.sleep("5 minutes").pipe(
        Effect.andThen(pass.pipe(Effect.andThen(Effect.sleep("30 minutes")), Effect.forever)),
      ),
    );
  }),
);
