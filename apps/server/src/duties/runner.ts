// @effect-diagnostics nodeBuiltinImport:off - the heartbeat is one small file.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { decideTick, type TickDecision, type TickInput } from "./duty.ts";

/** Everything the runner touches outside this file, so a test needs no server. */
export interface RunnerPorts {
  readonly readInput: () => TickInput;
  readonly start: (cardSlugs: ReadonlyArray<string>) => void;
  readonly now: () => Date;
  readonly heartbeatFile: string;
  readonly onIdle?: (decision: TickDecision) => void;
}

/**
 * One wake of the Duty runner: write the heartbeat first (Q2), then decide. When no card waits it
 * returns before any engine is touched, so an idle board costs no model call.
 */
export function runnerTick(ports: RunnerPorts): TickDecision {
  NodeFS.mkdirSync(NodePath.dirname(ports.heartbeatFile), { recursive: true });
  NodeFS.writeFileSync(ports.heartbeatFile, ports.now().toISOString());
  const decision = decideTick(ports.readInput());
  if (decision.kind === "start") ports.start(decision.cards);
  else ports.onIdle?.(decision);
  return decision;
}
