import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS } from "@t3tools/contracts";
import { connectionAtomRuntime } from "../connection/runtime";

/** A thread's copy counts, then each change. A server without the stream shows no counts. */
export const threadBlockCopiesLive = createEnvironmentRpcSubscriptionAtomFamily(
  connectionAtomRuntime,
  { label: "environment-data:threads:block-copies", tag: WS_METHODS.threadsSubscribeBlockCopies },
);

export const recordThreadBlockCopy = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:threads:record-block-copy",
  tag: WS_METHODS.threadsRecordBlockCopy,
});
