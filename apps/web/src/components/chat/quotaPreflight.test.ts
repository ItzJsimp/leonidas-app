import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { ProviderFailoverTarget } from "./providerFailover";
import { getQuotaPreflightAdvice, getUsageWarning, windowsForModel } from "./quotaPreflight";

const NOW = Date.parse("2026-10-11T12:00:00.000Z");
const RESET = "2026-10-12T00:00:00.000Z";

const window = (
  usedPercent: number,
  overrides: Partial<ServerProviderUsageWindow> = {},
): ServerProviderUsageWindow => ({
  id: "weekly",
  kind: "weekly",
  label: "Weekly",
  usedPercent,
  resetsAt: RESET,
  ...overrides,
});

const estimate = (
  remainingTokens: number,
): NonNullable<ServerProviderUsageWindow["tokenEstimate"]> => ({
  status: "estimated",
  message: "Estimated from measured turns",
  observedTokens: {
    uncachedInputTokens: 0,
    cachedInputTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
  },
  observedPercent: 60,
  samples: 3,
  since: "2026-10-11T00:00:00.000Z",
  through: "2026-10-11T11:00:00.000Z",
  remainingTokens,
});

const codexTarget: ProviderFailoverTarget = {
  instanceId: ProviderInstanceId.make("codex"),
  driverKind: ProviderDriverKind.make("codex"),
  label: "Codex",
  modelSelection: {
    instanceId: ProviderInstanceId.make("codex"),
    model: "gpt-6.1-sol",
    options: [{ id: "effort", value: "medium" }],
  },
  availableModels: [{ slug: "gpt-6.1-sol", name: "GPT-6.1 Sol", isDefault: true }],
};

const current = (windows: ServerProviderUsageWindow[]) => ({
  instanceId: "claudeAgent",
  driverKind: "claudeAgent",
  label: "Claude Jake",
  windows,
});

describe("getQuotaPreflightAdvice", () => {
  it("warns before the next turn when the account is close to its limit", () => {
    const advice = getQuotaPreflightAdvice({
      current: current([window(92)]),
      targets: [codexTarget],
      nowMs: NOW,
    });

    expect(advice?.target.label).toBe("Codex");
    expect(advice?.usedPercent).toBe(92);
  });

  it("stays quiet while the account has headroom", () => {
    expect(
      getQuotaPreflightAdvice({
        current: current([window(40)]),
        targets: [codexTarget],
        nowMs: NOW,
      }),
    ).toBeNull();
  });

  it("has nothing to suggest when no other account is ready", () => {
    expect(
      getQuotaPreflightAdvice({
        current: current([window(92)]),
        targets: [],
        nowMs: NOW,
      }),
    ).toBeNull();
  });

  it("leaves an exhausted account to the usage-limit banner", () => {
    expect(
      getQuotaPreflightAdvice({
        current: current([window(100)]),
        targets: [codexTarget],
        nowMs: NOW,
      }),
    ).toBeNull();
  });

  it("ignores a low token estimate while the percent has headroom", () => {
    expect(
      getQuotaPreflightAdvice({
        current: current([window(37, { tokenEstimate: estimate(724_337) })]),
        targets: [codexTarget],
        nowMs: NOW,
      }),
    ).toBeNull();
  });
});

describe("getUsageWarning", () => {
  const win = (kind: "session" | "weekly" | "monthly", usedPercent: number) =>
    ({ id: kind, kind, label: kind, usedPercent }) as const;

  it("warns the 5-hour window at 70% and the weekly window at 90%", () => {
    expect(getUsageWarning([win("session", 70), win("weekly", 89)], NOW)).toEqual({
      session: 70,
      weekly: null,
    });
    expect(getUsageWarning([win("session", 69), win("weekly", 90)], NOW)).toEqual({
      session: null,
      weekly: 90,
    });
  });

  it("reports both windows in one result", () => {
    expect(getUsageWarning([win("session", 80), win("weekly", 95)], NOW)).toEqual({
      session: 80,
      weekly: 95,
    });
  });

  it("stays quiet below thresholds, when exhausted, or for other windows", () => {
    expect(getUsageWarning([win("session", 40), win("weekly", 86)], NOW)).toBeNull();
    expect(getUsageWarning([win("session", 100), win("weekly", 100)], NOW)).toBeNull();
    expect(getUsageWarning([win("monthly", 95)], NOW)).toBeNull();
  });

  it("stays quiet for a window that has already reset", () => {
    const resetsAt = "2026-10-11T11:59:00.000Z";
    expect(getUsageWarning([{ ...win("session", 80), resetsAt }], NOW)).toBeNull();
  });
});

describe("windowsForModel", () => {
  const ids = (model: string, ...windowIds: string[]) =>
    windowsForModel(
      windowIds.map((id) => window(95, { id })),
      model,
    ).map(({ id }) => id);

  it("keeps another Claude model's own weekly window out", () => {
    const claude = ["five_hour", "seven_day", "seven_day_fable"];
    expect(ids("claude-opus-5-6", ...claude)).toEqual(["five_hour", "seven_day"]);
    expect(ids("claude-fable-5-2", ...claude)).toEqual(claude);
  });

  it("splits Antigravity windows between Gemini and other models", () => {
    expect(ids("gemini-3.8-flash", "gemini-5h", "3p-5h")).toEqual(["gemini-5h"]);
    expect(ids("claude-sonnet-5-5", "gemini-5h", "3p-5h")).toEqual(["3p-5h"]);
  });
});
