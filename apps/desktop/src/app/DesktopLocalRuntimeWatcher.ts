import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import type * as DesktopBackendManager from "../backend/DesktopBackendManager.ts";
import type * as DesktopUpdates from "../updates/DesktopUpdates.ts";
import type * as DesktopEnvironment from "./DesktopEnvironment.ts";
import type * as DesktopLifecycle from "./DesktopLifecycle.ts";
import * as LocalRuntimeSlot from "./DesktopLocalRuntimeSlot.ts";

// A few small file reads. Approving a change must show up at once, so this stays short.
const POLL = Duration.seconds(3);

/**
 * Opt-in local builds. Publishes what the stager built, what it holds and why a build failed, and
 * relaunches once when the running slot was marked bad. The next start sees healthy:false and loads
 * packaged UI and server, so the rollback relaunch cannot loop.
 */
export const watchLocalRuntime = (
  environment: Pick<
    DesktopEnvironment.DesktopEnvironment["Service"],
    "isPackaged" | "platform" | "stateDir" | "appVersion" | "localRuntimeSlotSha"
  >,
  updates: Pick<DesktopUpdates.DesktopUpdates["Service"], "setLocalUpdate">,
  lifecycle: Pick<DesktopLifecycle.DesktopLifecycle["Service"], "relaunch">,
  backend: Effect.Effect<Pick<DesktopBackendManager.DesktopBackendSnapshot, "ready">>,
) =>
  environment.isPackaged && environment.platform === "win32"
    ? Effect.gen(function* () {
        const { stateDir, appVersion } = environment;
        const slotSha = environment.localRuntimeSlotSha;
        const shellSha = LocalRuntimeSlot.readRunningShellSha(stateDir);
        const runningSha = slotSha ?? shellSha;
        if (runningSha !== null) LocalRuntimeSlot.writeRunningSha(stateDir, slotSha);
        let starting = shellSha !== null;
        while (true) {
          if (starting && (yield* backend).ready) {
            starting = false;
            LocalRuntimeSlot.markLocalAppStarting(stateDir, false);
          }
          const files = LocalRuntimeSlot.readLocalRuntimeFiles(stateDir);
          if (LocalRuntimeSlot.shouldRelaunchAfterRollback(slotSha, files.slotJson)) {
            yield* lifecycle.relaunch("local-runtime-rollback");
            return;
          }
          // Web files already copied into the running slot count as applied.
          const applied =
            slotSha === null
              ? runningSha
              : (LocalRuntimeSlot.readWebAppliedSha(stateDir, slotSha) ?? slotSha);
          const localApp = files.enabled
            ? LocalRuntimeSlot.readLocalApp(stateDir, appVersion)
            : null;
          const newApp = localApp?.usable && localApp.sha !== shellSha ? localApp.sha : null;
          const sha =
            newApp ??
            (files.enabled || slotSha !== null
              ? LocalRuntimeSlot.resolveLocalRuntimeUpdate({
                  runningSha: applied,
                  appVersion,
                  readyJson: files.readyJson,
                  slotJson: files.slotJson,
                  shellSha,
                })
              : null);
          const webOnly =
            newApp === null &&
            sha !== null &&
            slotSha !== null &&
            LocalRuntimeSlot.isWebOnlyLocalUpdate(
              LocalRuntimeSlot.readSlotJson(stateDir, slotSha),
              files.slotJson,
            );
          yield* updates.setLocalUpdate(
            sha,
            webOnly,
            files.enabled
              ? LocalRuntimeSlot.readLocalBuild({
                  stateDir,
                  runningSha: applied,
                  readySha: sha,
                  applies: newApp !== null ? "app" : webOnly ? "reload" : "restart",
                })
              : null,
          );
          yield* Effect.sleep(POLL);
        }
      })
    : Effect.void;
