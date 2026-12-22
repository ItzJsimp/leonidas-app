// @effect-diagnostics nodeBuiltinImport:off - the CPU reading comes from node:os.
// @effect-diagnostics globalDate:off - the local hour of the engine clock.
import * as NodeOS from "node:os";

import type { ServerProvider } from "@t3tools/contracts";

import { liveWindows, peakPercent } from "../mcp/spawnQuotaGuard.ts";
import type { Window } from "./arbitrage.ts";
import type { Conditions } from "./duty.ts";

const NEVER = "9999-12-31T00:00:00.000Z";
const BUSY_ABOVE = 0.85;

const providerOf = (providers: ReadonlyArray<ServerProvider>, engine: string | null) => {
  const at = engine?.indexOf("/") ?? -1;
  const id = at < 1 ? undefined : engine!.slice(0, at);
  return providers.find((provider) => provider.instanceId === id);
};

/** A plan account reports usage windows and costs nothing per token; a local model costs nothing. */
const isPaid = (provider: ServerProvider, nowMs: number) =>
  provider.driver !== "ollama" && liveWindows(provider, nowMs).length === 0;

/**
 * What the brakes read for one engine. No engine, or one the app does not know, reads as no quota
 * left, so a reserve line stops it. An account with no meter reads as full quota.
 */
export function engineConditions(input: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly engine: string | null;
  readonly nowMs: number;
  readonly dollarsToday: number;
  readonly cpuBusy: boolean;
}): Conditions {
  const provider = providerOf(input.providers, input.engine);
  const peak = provider === undefined ? 100 : (peakPercent(provider, input.nowMs) ?? 0);
  return {
    quotaLeft: Math.max(0, 1 - peak / 100),
    dollarsToday: input.dollarsToday,
    paidEngine: provider === undefined ? false : isPaid(provider, input.nowMs),
    hour: new Date(input.nowMs).getHours(),
    cpuBusy: input.cpuBusy,
    rateLimited: provider?.connectionIssue === "quota_reached",
  };
}

/** Whether a run on this engine adds to the day's dollar spend. */
export const enginePaid = (
  providers: ReadonlyArray<ServerProvider>,
  engine: string | null,
  nowMs: number,
) => {
  const provider = providerOf(providers, engine);
  return provider !== undefined && isPaid(provider, nowMs);
};

/** The engine ids `auto` may choose from: subscription plans and local models, never a paid key. */
export function autoWindows(providers: ReadonlyArray<ServerProvider>, nowMs: number): Window[] {
  return providers.flatMap((provider): Window[] => {
    const model = provider.models.find((item) => item.isDefault === true) ?? provider.models[0];
    if (!provider.enabled || !provider.installed || model === undefined) return [];
    const live = liveWindows(provider, nowMs);
    const engine = `${provider.instanceId}/${model.slug}`;
    if (live.length > 0) {
      const resets = live.flatMap((window) =>
        window.resetsAt === undefined ? [] : [window.resetsAt],
      );
      return [
        {
          engine,
          subscription: true,
          unused: Math.max(0, 1 - (peakPercent(provider, nowMs) ?? 0) / 100),
          resetsAt: resets.sort()[0] ?? NEVER,
        },
      ];
    }
    return provider.driver === "ollama"
      ? [{ engine, subscription: false, unused: 1, resetsAt: NEVER }]
      : [];
  });
}

/** Share of CPU time not idle between two `os.cpus()` readings. */
export function busyShare(
  before: ReadonlyArray<{ readonly idle: number; readonly total: number }>,
  after: ReadonlyArray<{ readonly idle: number; readonly total: number }>,
) {
  let idle = 0;
  let total = 0;
  after.forEach((cpu, index) => {
    idle += cpu.idle - (before[index]?.idle ?? 0);
    total += cpu.total - (before[index]?.total ?? 0);
  });
  return total <= 0 ? 0 : 1 - idle / total;
}

const sampleCpu = () =>
  NodeOS.cpus().map(({ times }) => {
    const total = times.user + times.nice + times.sys + times.idle + times.irq;
    return { idle: times.idle, total };
  });
let lastCpu = sampleCpu();
let lastAt = Date.now();
let lastBusy = false;
const MIN_SPAN_MS = 30_000;

/**
 * True when the CPU was busy since the last reading, so Duties halve their parallel runs. Each
 * Duty in one tick asks, so a reading under 30 seconds old is reused: a shorter span is noise.
 */
export function cpuBusyNow(): boolean {
  const now = Date.now();
  if (now - lastAt < MIN_SPAN_MS) return lastBusy;
  const next = sampleCpu();
  lastBusy = busyShare(lastCpu, next) > BUSY_ABOVE;
  lastCpu = next;
  lastAt = now;
  return lastBusy;
}
