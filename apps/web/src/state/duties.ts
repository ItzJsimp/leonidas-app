import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts";

import { connectionAtomRuntime } from "../connection/runtime";

/** Saves one agent's Duty and the shared brakes. */
export const dutiesConfigure = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:duties:configure",
  tag: WS_METHODS.dutiesConfigure,
});

/** Replays a Duty on the last 20 finished cards, with no model call. */
export const dutiesDryRun = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:duties:dry-run",
  tag: WS_METHODS.dutiesDryRun,
});

/** Pauses or resumes every Duty. */
export const dutiesSetPaused = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:duties:set-paused",
  tag: WS_METHODS.dutiesSetPaused,
});

/** Deletes one of an agent's lessons. */
export const dutiesRemoveLesson = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:duties:remove-lesson",
  tag: WS_METHODS.dutiesRemoveLesson,
});
