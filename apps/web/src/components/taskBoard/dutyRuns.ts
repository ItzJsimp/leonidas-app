import { WS_METHODS, type DutyRun } from "@t3tools/contracts";
import { createEnvironmentRpcQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";

import { connectionAtomRuntime } from "~/connection/runtime";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";

const dutiesStatusQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:duties:status",
  tag: WS_METHODS.dutiesStatus,
  staleTimeMs: 3_000,
  idleTtlMs: 60_000,
  refreshIntervalMs: 5_000,
});

const NO_RUNS: ReadonlyMap<string, DutyRun> = new Map();

/** The Duty runner's status: running cards, idle reasons, and every saved Duty with its brakes. */
export function useDutiesStatus() {
  const environmentId = usePrimaryEnvironmentId();
  return useEnvironmentQuery(
    environmentId ? dutiesStatusQuery({ environmentId, input: {} }) : null,
  );
}

/** The cards an on-duty agent is running now, by task id. Empty while Duties are off. */
export function useDutyRuns(): ReadonlyMap<string, DutyRun> {
  const status = useDutiesStatus();
  const runs = status.data?.runs;
  return runs && runs.length > 0 ? new Map(runs.map((run) => [run.taskId, run])) : NO_RUNS;
}
