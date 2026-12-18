import { RegistryContext } from "@effect/atom-react";
import {
  type AtomCommand,
  type AtomCommandOptions,
  type AtomCommandResult,
  runAtomCommand,
} from "@t3tools/client-runtime/state/runtime";
import { useContext } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

export function useAtomCommand<A, E, W>(
  command: AtomCommand<W, A, E>,
  options?: string | AtomCommandOptions,
): (value: W) => Promise<AtomCommandResult<A, E>> {
  const registry = useContext(RegistryContext);
  const label = typeof options === "string" ? options : (options?.label ?? command.label);
  const reportFailure = typeof options === "string" ? true : (options?.reportFailure ?? true);
  const reportDefect = typeof options === "string" ? true : (options?.reportDefect ?? true);

  // Callers compare the function by identity in render (the file save session). The compiler that
  // stabilizes it is off in dev and tests, where a new closure each render loops forever.
  return useStableCallback((value: W) =>
    runAtomCommand(registry, command, value, { label, reportFailure, reportDefect }),
  );
}
