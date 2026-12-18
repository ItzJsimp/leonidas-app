import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts";

import { connectionAtomRuntime } from "~/connection/runtime";

export const helpAsk = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:help:ask",
  tag: WS_METHODS.helpAsk,
});
