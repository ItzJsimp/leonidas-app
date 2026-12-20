import type { OrchestrationV2ProviderTurn, OrchestrationV2TurnItem } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  USAGE_ERROR_KINDS,
  isCompleteUsageEvent,
  sanitizeUsageProperties,
} from "../../lib/usageAnalytics/usageEvents";
import { tierOf } from "../../lib/usageAnalytics/usageTiers";
import { collectTurnLatency, selectionEffort } from "./useTurnLatencyTelemetry";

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
    const first = collectTurnLatency([turn("t1")], items, "claudeAgent", "high", seen, NOW);
    expect(first).toEqual([
      {
        ms: 8000,
        ms_first_output: 2000,
        ms_tools: 2000,
        tool_calls: 1,
        provider: "claudeAgent",
        effort: "high",
        status: "completed",
      },
    ]);
    expect(collectTurnLatency([turn("t1")], items, "claudeAgent", "high", seen, NOW)).toEqual([]);
  });

  it("carries a token bucket, never the exact count", () => {
    const withTokens = turn("t9", { turnTokenUsage: { inputTokens: 4000, outputTokens: 1500 } });
    const [event] = collectTurnLatency([withTokens], [], "codex", null, new Set(), NOW);
    expect(event?.tokens_bucket).toBe("1k_10k");
    expect(JSON.stringify(event)).not.toContain("5500");
  });

  it("carries a cost bucket from the provider's cost, never the exact amount", () => {
    const priced = turn("t8", {
      turnTokenUsage: { inputTokens: 10, outputTokens: 5, costUsd: 0.4321 },
    });
    const [event] = collectTurnLatency([priced], [], "claudeAgent", null, new Set(), NOW);
    expect(event?.cost_bucket).toBe("10c_1usd");
    expect(JSON.stringify(event)).not.toContain("0.4321");
    const [free] = collectTurnLatency([turn("t7")], [], "codex", null, new Set(), NOW);
    expect(free?.cost_bucket).toBeUndefined();
  });

  it("sends nothing for a turn that never started, is running, or ended long ago", () => {
    const seen = new Set<string>();
    const turns = [
      turn("a", { startedAt: null }),
      turn("b", { status: "running", completedAt: null }),
      turn("c", { completedAt: "2026-12-18T11:00:00Z", startedAt: "2026-12-18T10:59:00Z" }),
    ];
    expect(collectTurnLatency(turns, [], "codex", null, seen, NOW)).toEqual([]);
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

describe("effort, retry and error kinds", () => {
  it("keeps effort only from a fixed list and reads it from the model options", () => {
    expect(sanitizeUsageProperties("turn_latency", { ms: 5, effort: "xhigh" }).effort).toBe(
      "xhigh",
    );
    expect(sanitizeUsageProperties("turn_latency", { ms: 5, effort: "my prompt" })).toEqual({
      ms: 5,
    });
    expect(selectionEffort([{ id: "model_speed", value: "fast" }])).toBeNull();
    expect(selectionEffort([{ id: "reasoningEffort", value: "high" }])).toBe("high");
    expect(selectionEffort(undefined)).toBeNull();
  });

  it("sends retry_pressed only with a known target", () => {
    expect(tierOf("retry_pressed")).toBe("usage");
    const bad = sanitizeUsageProperties("retry_pressed", { target: "C:/Users/me" });
    expect(isCompleteUsageEvent("retry_pressed", bad)).toBe(false);
    const good = sanitizeUsageProperties("retry_pressed", { target: "reconnect" });
    expect(isCompleteUsageEvent("retry_pressed", good)).toBe(true);
  });

  it("knows the three reliability error kinds", () => {
    for (const kind of ["provider_error", "turn_failed", "connection_lost"]) {
      expect(USAGE_ERROR_KINDS).toContain(kind);
      expect(sanitizeUsageProperties("error_shown", { kind })).toEqual({ kind });
    }
  });
});

describe("token bucket", () => {
  it("puts a finished turn's input and output tokens into one coarse step", () => {
    const withTokens = turn("t9", { turnTokenUsage: { inputTokens: 4000, outputTokens: 2500 } });
    const [props] = collectTurnLatency([withTokens], [], "codex", null, new Set(), NOW);
    expect(props?.tokens_bucket).toBe("1k_10k");
    const [none] = collectTurnLatency([turn("t10")], [], "codex", null, new Set(), NOW);
    expect(none?.tokens_bucket).toBeUndefined();
  });
});
