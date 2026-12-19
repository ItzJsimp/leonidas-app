import type { OrchestrationV2ProviderTurn, OrchestrationV2TurnItem } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  isCompleteUsageEvent,
  sanitizeUsageProperties,
} from "../../lib/usageAnalytics/usageEvents";
import { tierOf } from "../../lib/usageAnalytics/usageTiers";
import { collectTurnLatency } from "./useTurnLatencyTelemetry";

const NOW = Date.parse("2026-12-18T12:00:10Z");

function turn(id: string, over: Record<string, unknown> = {}): OrchestrationV2ProviderTurn {
  return {
    id,
    status: "completed",
    startedAt: "2026-12-18T12:00:00Z",
    completedAt: "2026-12-18T12:00:08Z",
    ...over,
  } as unknown as OrchestrationV2ProviderTurn;
}

function item(type: string, providerTurnId: string, startedAt: string, completedAt?: string) {
  return { type, providerTurnId, startedAt, completedAt } as unknown as OrchestrationV2TurnItem;
}

describe("collectTurnLatency", () => {
  it("reports one event for a finished turn, then none for the same turn", () => {
    const seen = new Set<string>();
    const items = [
      item("reasoning", "t1", "2026-12-18T12:00:02Z"),
      item("command_execution", "t1", "2026-12-18T12:00:03Z", "2026-12-18T12:00:05Z"),
      item("assistant_message", "t2", "2026-12-18T12:00:01Z"),
    ];
    const first = collectTurnLatency([turn("t1")], items, "claudeAgent", seen, NOW);
    expect(first).toEqual([
      {
        ms: 8000,
        ms_first_output: 2000,
        ms_tools: 2000,
        tool_calls: 1,
        provider: "claudeAgent",
        status: "completed",
      },
    ]);
    expect(collectTurnLatency([turn("t1")], items, "claudeAgent", seen, NOW)).toEqual([]);
  });

  it("sends nothing for a turn that never started, is running, or ended long ago", () => {
    const seen = new Set<string>();
    const turns = [
      turn("a", { startedAt: null }),
      turn("b", { status: "running", completedAt: null }),
      turn("c", { completedAt: "2026-12-18T11:00:00Z", startedAt: "2026-12-18T10:59:00Z" }),
    ];
    expect(collectTurnLatency(turns, [], "codex", seen, NOW)).toEqual([]);
  });
});

describe("turn_latency event", () => {
  it("is a Performance event and keeps only the fixed provider and status", () => {
    expect(tierOf("turn_latency")).toBe("performance");
    const clean = sanitizeUsageProperties("turn_latency", {
      ms: 1234.6,
      tool_calls: 2,
      provider: "my prompt",
      status: "C:/Users/me",
      prompt: "secret",
    });
    expect(clean).toEqual({ ms: 1235, tool_calls: 2 });
    expect(isCompleteUsageEvent("turn_latency", clean)).toBe(false);
    expect(
      isCompleteUsageEvent(
        "turn_latency",
        sanitizeUsageProperties("turn_latency", { ms: 5, status: "failed" }),
      ),
    ).toBe(true);
  });
});
