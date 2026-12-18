import { type EnvironmentId, type ScheduledTask, WS_METHODS } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "@t3tools/client-runtime/state/runtime";

import { connectionAtomRuntime } from "../../connection/runtime";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import {
  type AutomationRow,
  agentRows,
  type EnvironmentTasks,
  fromEntry,
  GROUPS,
} from "./automations.logic";

const automationsListQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:automations:list",
  tag: WS_METHODS.automationsList,
  staleTimeMs: 15_000,
  idleTtlMs: 5 * 60_000,
  refreshIntervalMs: 30_000,
});

export const automationsSetEnabled = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:automations:set-enabled",
  tag: WS_METHODS.automationsSetEnabled,
});

export const automationsSetSchedule = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:automations:set-schedule",
  tag: WS_METHODS.automationsSetSchedule,
});

export const automationsRunNow = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:automations:run-now",
  tag: WS_METHODS.automationsRunNow,
});

const NO_TASKS: ReadonlyArray<EnvironmentJob> = [];
const NO_GROUPS: ReadonlyArray<EnvironmentTasks> = [];

export interface EnvironmentJob {
  readonly environmentId: EnvironmentId;
  readonly task: ScheduledTask;
}

export interface DisconnectedComputer {
  readonly environmentId: EnvironmentId;
  readonly label: string;
}

export interface AutomationsData {
  readonly environmentId: ReturnType<typeof usePrimaryEnvironmentId>;
  readonly rows: ReadonlyArray<AutomationRow>;
  /** The full agent jobs of every connected computer, so a row can open the edit form. */
  readonly scheduledTasks: ReadonlyArray<EnvironmentJob>;
  /** Computers that are saved but not connected, so their jobs cannot be shown. */
  readonly disconnected: ReadonlyArray<DisconnectedComputer>;
  readonly loading: boolean;
  /** A connected computer has not sent its agent jobs yet, so "no jobs" is not known. */
  readonly jobsLoading: boolean;
  readonly error: string | null;
  readonly registerBuiltAt: string | null;
  readonly refresh: () => void;
}

const SETTLING: ReadonlySet<string> = new Set(["connected", "connecting", "reconnecting"]);

/** The live jobs of each computer in the key (ids joined by a newline), in one value. */
const jobsAtom = Atom.family((key: string) =>
  Atom.make((get) =>
    (key === "" ? [] : (key.split("\n") as EnvironmentId[])).map((environmentId) => {
      const result = get(serverEnvironment.scheduledTasksLive({ environmentId, input: {} }));
      return [
        environmentId,
        Option.getOrNull(AsyncResult.value(result))?.tasks ?? null,
        AsyncResult.isInitial(result),
      ] as const;
    }),
  ),
);

/** App automations, agent schedules and the AIOS register, in tab order. */
export function useAutomations(): AutomationsData {
  const environmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const connected = environments.filter(
    (entry) => entry.connection.phase === "connected" && entry.serverConfig !== null,
  );
  const disconnected = environments
    // A computer that is still connecting is not "not connected". Its jobs show in a moment.
    .filter((entry) => !SETTLING.has(entry.connection.phase))
    .map((entry) => ({ environmentId: entry.environmentId, label: entry.label }));
  const connectedKey = connected.map((entry) => entry.environmentId).join("\n");
  const jobs = useAtomValue(jobsAtom(connectedKey));
  const list = useEnvironmentQuery(
    environmentId ? automationsListQuery({ environmentId, input: {} }) : null,
  );
  const groups = connected.map((entry) => ({
    environmentId: entry.environmentId,
    label: entry.label,
    tasks: jobs.find(([id]) => id === entry.environmentId)?.[1] ?? [],
  }));
  const agents = agentRows(
    groups.length > 0 ? groups : NO_GROUPS,
    environmentId,
    environments.length > 1,
  );
  const rows = [...(list.data?.entries ?? []).map(fromEntry), ...agents].toSorted((a, b) => {
    const order = new Map(GROUPS.map((group, index) => [group.id, index]));
    return order.get(a.group)! - order.get(b.group)!;
  });
  const scheduledTasks = groups.flatMap((group) =>
    group.tasks.map((task) => ({ environmentId: group.environmentId, task })),
  );
  return {
    environmentId,
    rows,
    scheduledTasks: scheduledTasks.length > 0 ? scheduledTasks : NO_TASKS,
    disconnected,
    loading: list.data === null && list.error === null,
    jobsLoading: jobs.some(([, , initial]) => initial),
    error: list.error,
    registerBuiltAt: list.data?.registerBuiltAt ?? null,
    refresh: list.refresh,
  };
}
