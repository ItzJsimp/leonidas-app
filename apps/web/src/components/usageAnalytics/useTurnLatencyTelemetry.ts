import type { OrchestrationV2ProviderTurn, OrchestrationV2TurnItem } from "@t3tools/contracts";
import { useEffect, useRef } from "react";

import {
  isToolCallItem,
  measureTurnTiming,
  parseTimestamp,
} from "../chat/AgentVelocityMeter.logic";
import { sendUsageEvent } from "../../lib/usageAnalytics/sendUsageEvent";

/** A turn that ended longer ago than this was loaded from history, not just finished. */
const FRESH_MS = 60_000;
const SEEN_LIMIT = 200;

const REPORTED_STATUSES: ReadonlySet<string> = new Set(["completed", "failed", "interrupted"]);

/**
 * Event properties for each turn that just finished and was not reported yet. A turn that never
 * started, is still running, or ended long ago gives nothing. `seen` is updated in place.
 */
export function collectTurnLatency(
  turns: ReadonlyArray<OrchestrationV2ProviderTurn>,
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  provider: string | null,
  seen: Set<string>,
  now: number,
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const turn of turns) {
    if (seen.has(turn.id) || !REPORTED_STATUSES.has(turn.status)) continue;
    const start = parseTimestamp(turn.startedAt);
    const end = parseTimestamp(turn.completedAt);
    // Old turns are skipped before `seen` and before any item scan, so a long chat costs nothing.
    if (start === null || end === null || now - end > FRESH_MS) continue;
    if (seen.size >= SEEN_LIMIT) seen.clear();
    seen.add(turn.id);
    const own = items.filter((item) => item.providerTurnId === turn.id);
    const { toolWaitMs, firstOutputMs } = measureTurnTiming(turn.id, own, start, end);
    out.push({
      ms: Math.max(0, end - start),
      ms_first_output: firstOutputMs ?? undefined,
      ms_tools: toolWaitMs,
      tool_calls: own.filter(isToolCallItem).length,
      provider,
      status: turn.status,
    });
  }
  return out;
}

/** Performance switch: one `turn_latency` event for each turn of the open chat that finishes. */
export function useTurnLatencyTelemetry(
  turns: ReadonlyArray<OrchestrationV2ProviderTurn> | undefined,
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  provider: string | null,
): void {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!turns) return;
    for (const props of collectTurnLatency(turns, items, provider, seen.current, Date.now())) {
      sendUsageEvent("turn_latency", props);
    }
  }, [turns, items, provider]);
}
