import {
  DesktopUpdateActionResultSchema,
  DesktopUpdateChannelSchema,
  DesktopUpdateCheckResultSchema,
  DesktopUpdateStateSchema,
  ReleaseControlAction,
  ReleaseControlResult,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopEnvironment from "../../app/DesktopEnvironment.ts";
import * as DesktopLifecycle from "../../app/DesktopLifecycle.ts";
import {
  applyLocalRuntimeWeb,
  removeLocalChangeFile,
  startLocalBuildWatcher,
} from "../../app/DesktopLocalRuntimeSlot.ts";
import * as DesktopUpdates from "../../updates/DesktopUpdates.ts";
import { runReleaseControl, type Gh } from "../../updates/releaseControl.ts";
import * as IpcChannels from "../channels.ts";
import * as DesktopIpc from "../DesktopIpc.ts";

export const getUpdateState = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.UPDATE_GET_STATE_CHANNEL,
  payload: Schema.Void,
  result: DesktopUpdateStateSchema,
  handler: Effect.fn("desktop.ipc.updates.getState")(function* () {
    const updates = yield* DesktopUpdates.DesktopUpdates;
    return yield* updates.getState;
  }),
});

export const setUpdateChannel = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.UPDATE_SET_CHANNEL_CHANNEL,
  payload: DesktopUpdateChannelSchema,
  result: DesktopUpdateStateSchema,
  handler: Effect.fn("desktop.ipc.updates.setChannel")(function* (channel) {
    const updates = yield* DesktopUpdates.DesktopUpdates;
    return yield* updates.setChannel(channel);
  }),
});

export const setAutoInstall = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.UPDATE_SET_AUTO_INSTALL_CHANNEL,
  payload: Schema.Boolean,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.updates.setAutoInstall")(function* (enabled) {
    const updates = yield* DesktopUpdates.DesktopUpdates;
    return yield* updates.setAutoInstall(enabled);
  }),
});

export const downloadUpdate = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.UPDATE_DOWNLOAD_CHANNEL,
  payload: Schema.Void,
  result: DesktopUpdateActionResultSchema,
  handler: Effect.fn("desktop.ipc.updates.download")(function* () {
    const updates = yield* DesktopUpdates.DesktopUpdates;
    return yield* updates.download;
  }),
});

export const installUpdate = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.UPDATE_INSTALL_CHANNEL,
  payload: Schema.Void,
  result: DesktopUpdateActionResultSchema,
  handler: Effect.fn("desktop.ipc.updates.install")(function* () {
    const updates = yield* DesktopUpdates.DesktopUpdates;
    const state = yield* updates.getState;
    if (state.localUpdateSha !== undefined && state.downloadedVersion === null) {
      // Web-only: copy the web files into the running slot. The window reloads, the server and agents keep running.
      if (state.localUpdateWebOnly && state.runningLocalSha !== undefined) {
        const environment = yield* DesktopEnvironment.DesktopEnvironment;
        if (
          applyLocalRuntimeWeb(environment.stateDir, state.runningLocalSha, state.localUpdateSha)
        ) {
          yield* updates.setLocalUpdate(null);
          return { accepted: true, completed: true, failed: false, state };
        }
      }
      // A staged local build is applied by a plain relaunch, not by the installer.
      yield* (yield* DesktopLifecycle.DesktopLifecycle).relaunch("local-runtime-update");
      return { accepted: true, completed: false, failed: false, state };
    }
    return yield* updates.install;
  }),
});

export const checkForUpdate = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.UPDATE_CHECK_CHANNEL,
  payload: Schema.Void,
  result: DesktopUpdateCheckResultSchema,
  handler: Effect.fn("desktop.ipc.updates.check")(function* () {
    const updates = yield* DesktopUpdates.DesktopUpdates;
    return yield* updates.check("web-ui");
  }),
});

export const removeLocalChange = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.REMOVE_LOCAL_CHANGE_CHANNEL,
  payload: Schema.String,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.updates.removeLocalChange")(function* (id: string) {
    const environment = yield* DesktopEnvironment.DesktopEnvironment;
    if (!removeLocalChangeFile(environment.stateDir, id)) {
      return yield* new ReleaseControlError({ message: "This change is landing or already gone." });
    }
    yield* Effect.sync(startLocalBuildWatcher);
  }),
});

export class ReleaseControlError extends Schema.TaggedError<ReleaseControlError>()(
  "ReleaseControlError",
  { message: Schema.String },
) {}

/** Dev only: refuses unless
 this app runs a staged local build. `gh` is a seam for tests. */
export const releaseControlWith = (gh?: Gh) =>
  Effect.fn("desktop.ipc.updates.releaseControl")(function* (action: ReleaseControlAction) {
    const state = yield* (yield* DesktopUpdates.DesktopUpdates).getState;
    if (state.runningLocalSha === undefined) {
      return yield* Effect.fail(
        new ReleaseControlError({ message: "Release controls need a staged local build." }),
      );
    }
    return yield* Effect.tryPromise({
      try: () => runReleaseControl(action, gh),
      catch: (cause) =>
        new ReleaseControlError({
          message: cause instanceof Error ? cause.message : String(cause),
        }),
    });
  });

export const releaseControl = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.RELEASE_CONTROL_CHANNEL,
  payload: ReleaseControlAction,
  result: ReleaseControlResult,
  handler: releaseControlWith(),
});
