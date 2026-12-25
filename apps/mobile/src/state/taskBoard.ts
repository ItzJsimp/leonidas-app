import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { createTaskBoardWorkspaceQueryAtomFamily } from "@t3tools/client-runtime/state/task-board-workspace";
import { WS_METHODS } from "@t3tools/contracts";
import { connectionAtomRuntime } from "../connection/runtime";

/** The environment's own task cards (AIOS and native), read from disk with no GitHub round trip. */
export const taskBoardWorkspaceQuery = createTaskBoardWorkspaceQueryAtomFamily(
  connectionAtomRuntime,
  { label: "mobile:task-board:workspace" },
);

export const taskBoardCardCreate = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "mobile:task-board:card-create",
  tag: WS_METHODS.taskBoardCardCreate,
});

export const taskBoardCardUpdate = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "mobile:task-board:card-update",
  tag: WS_METHODS.taskBoardCardUpdate,
});
