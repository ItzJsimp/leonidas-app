import { type TaskBoardWorkspaceSnapshot, WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import type { Atom } from "effect/reactivity";

import type * as EnvironmentRegistry from "../connection/registry.ts";
import { type EnvironmentRpcInput, request } from "../rpc/client.ts";
import { createEnvironmentQueryAtomFamily } from "./runtime.ts";

type Input = Omit<EnvironmentRpcInput<typeof WS_METHODS.taskBoardWorkspace>, "knownVersion">;

/**
 * The task board read, polled every few seconds. It names the board it holds, and the server
 * answers "unchanged" instead of sending it again. The query then keeps the same object.
 */
export function createTaskBoardWorkspaceQueryAtomFamily<R, ER>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry.EnvironmentRegistry | R, ER>,
  options: { readonly label: string },
) {
  return createEnvironmentQueryAtomFamily(runtime, {
    label: options.label,
    staleTimeMs: 3_000,
    idleTtlMs: 30_000,
    execute: (input: Input, _emit, held: TaskBoardWorkspaceSnapshot | undefined) =>
      request(WS_METHODS.taskBoardWorkspace, {
        ...input,
        knownVersion: held?.version ?? "",
      }).pipe(
        // "unchanged" answers only a version we sent, so there is a held board.
        Effect.map((reply) => ("unchanged" in reply ? held! : reply)),
      ),
  });
}
