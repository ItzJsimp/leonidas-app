import { createEnvironmentRpcQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import {
  WS_METHODS,
  type EnvironmentId,
  type ThreadCost,
  type ThreadCostsResult,
  type ThreadId,
} from "@t3tools/contracts";
import { useEffect, useEffectEvent, useRef } from "react";

import { connectionAtomRuntime } from "~/connection/runtime";

import { useEnvironmentQuery } from "./query";

/** The most chats one request may name. */
const MAX_THREADS = 500;

const threadCostsQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:subagent-runs:thread-costs",
  tag: WS_METHODS.subagentRunsThreadCosts,
  staleTimeMs: 5_000,
  idleTtlMs: 30_000,
});

export interface ThreadCosts {
  readonly result: ThreadCostsResult | null;
  readonly costOf: (threadId: string | null) => ThreadCost | undefined;
  readonly refresh: () => void;
}

/**
 * What these chats and every helper under them cost. Rows that name the same chats share one
 * request. An older server has no such call: the result stays null and no cost shows.
 */
export function useThreadCosts(
  environmentId: EnvironmentId,
  threadIds: ReadonlyArray<ThreadId>,
): ThreadCosts {
  const { data, refresh } = useEnvironmentQuery(
    threadIds.length === 0
      ? null
      : threadCostsQuery({ environmentId, input: { threadIds: threadIds.slice(0, MAX_THREADS) } }),
  );
  const byId = new Map(data?.threads.map((cost) => [cost.threadId as string, cost]));
  return {
    result: data,
    costOf: (threadId) => (threadId === null ? undefined : byId.get(threadId)),
    refresh,
  };
}

/** Reads the cost again when `value` changes, for example when a helper ends. Not on mount. */
export function useRefreshOnChange(refresh: () => void, value: number | boolean): void {
  const seen = useRef(value);
  const onChange = useEffectEvent(refresh);
  useEffect(() => {
    if (seen.current === value) return;
    seen.current = value;
    onChange();
  }, [value]);
}
