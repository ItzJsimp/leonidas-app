import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts";

import { connectionAtomRuntime } from "../connection/runtime";

/** Merges the record with the server's device file and the AIOS copy, and returns the merge. */
export const teachStatusSync = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:teach-status:sync",
  tag: WS_METHODS.teachStatusSync,
});
