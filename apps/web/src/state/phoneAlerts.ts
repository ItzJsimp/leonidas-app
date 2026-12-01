import { WS_METHODS } from "@t3tools/contracts";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";

import { connectionAtomRuntime } from "../connection/runtime";

export const pushKey = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:push:key",
  tag: WS_METHODS.pushKey,
});

export const pushSubscribe = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:push:subscribe",
  tag: WS_METHODS.pushSubscribe,
});
