import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import type * as DesktopUpdates from "../updates/DesktopUpdates.ts";
import type * as DesktopEnvironment from "./DesktopEnvironment.ts";
import type * as DesktopLifecycle from "./DesktopLifecycle.ts";
import * as LocalRuntimeSlot from "./DesktopLocalRuntimeSlot.ts";

const POLL = Duration.seconds(15);

/**
 * Opt-in hot apply. Publishes a staged local build to the update state, and relaunches once when
 * the running slot was marked bad. The next start sees healthy:false and loads packaged UI and
 * server, so the rollback relaunch cannot loop.
 */
export const watchLocalRuntime = (
  environment: Pick<
    DesktopEnvironment.DesktopEnvironment["Service"],
    "isPackaged" | "platform" | "stateDir" | "appVersion" | "localRuntimeSlotSha"
  >,
  updates: Pick<DesktopUpdates.DesktopUpdates["Service"], "setLocalUpdate">,
  lifecycle: Pick<DesktopLifecycle.DesktopLifecycle["Service"], "relaunch">,
) =>
  environment.isPackaged && environment.platform === "win32"
    ? Effect.gen(function* () {
        const runningSha = environment.localRuntimeSlotSha;
        if (runningSha !== null) LocalRuntimeSlot.writeRunningSha(environment.stateDir, runningSha);
        while (true) {
          const files = LocalRuntimeSlot.readLocalRuntimeFiles(environment.stateDir);
          if (LocalRuntimeSlot.shouldRelaunchAfterRollback(runningSha, files.slotJson)) {
            yield* lifecycle.relaunch("local-runtime-rollback");
            return;
          }
          // Web files already copied into the running slot count as applied.
          const applied =
            runningSha === null
              ? null
              : LocalRuntimeSlot.readWebAppliedSha(environment.stateDir, runningSha);
          const sha =
            files.enabled || runningSha !== null
              ? LocalRuntimeSlot.resolveLocalRuntimeUpdate({
                  runningSha: applied ?? runningSha,
                  appVersion: environment.appVersion,
                  readyJson: files.readyJson,
                  slotJson: files.slotJson,
                })
              : null;
          const webOnly =
            sha !== null &&
            runningSha !== null &&
            LocalRuntimeSlot.isWebOnlyLocalUpdate(
              LocalRuntimeSlot.readSlotJson(environment.stateDir, runningSha),
              files.slotJson,
            );
          yield* updates.setLocalUpdate(sha, webOnly);
          yield* Effect.sleep(POLL);
        }
      })
    : Effect.void;
