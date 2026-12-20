import type { OrchestrationV2ProviderTurn, OrchestrationV2TurnItem } from "@t3tools/contracts";
import { REASONING_EFFORT_OPTION_IDS } from "@t3tools/client-runtime/state/thread-execution";
import { useEffect, useRef } from "react";

import {
  isToolCallItem,
  measureTurnTiming,
  parseTimestamp,
} from "../chat/AgentVelocityMeter.logic";
import { sendUsageEvent } from "../../lib/usageAnalytics/sendUsageEvent";
import { costBucket, tokenBucket } from "../../lib/usageAnalytics/usageEvents";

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
  effort: string | null,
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
      effort,
      status: turn.status,
      tokens_bucket: tokenBucket(
        (turn.turnTokenUsage?.inputTokens ?? 0) + (turn.turnTokenUsage?.outputTokens ?? 0),
      ),
      cost_bucket: costBucket(turn.turnTokenUsage?.costUsd),
    });
  }
  return out;
}

/** The effort word in a thread's model options, if any. The event keeps only known levels. */
export function selectionEffort(
  options: ReadonlyArray<{ readonly id: string; readonly value: unknown }> | undefined,
): string | null {
  const found = options?.find(
    (option) => REASONING_EFFORT_OPTION_IDS.includes(option.id) && typeof option.value === "string",
  );
  return typeof found?.value === "string" ? found.value : null;
}

/**
 * Performance switch: one `turn_latency` event for each turn of the open chat that finishes, and
 * one `error_shown` for a failed turn. `failureClass` is the run's fixed failure class.
 */
export function useTurnLatencyTelemetry(
  turns: ReadonlyArray<OrchestrationV2ProviderTurn> | undefined,
  items: ReadonlyArray<OrchestrationV2TurnItem>,
  provider: string | null,
  effort: string | null,
  failureClass: string | null | undefined,
): void {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!turns) return;
    const now = Date.now();
    for (const props of collectTurnLatency(turns, items, provider, effort, seen.current, now)) {
      sendUsageEvent("turn_latency", props);
      // Token size is Usage data, so it travels apart from the Performance timings.
      sendUsageEvent("turn_tokens", props);
      if (props.status === "failed") {
        sendUsageEvent("error_shown", {
          kind: failureClass === "provider_error" ? "provider_error" : "turn_failed",
        });
      }
    }
  }, [turns, items, provider, effort, failureClass]);
}
