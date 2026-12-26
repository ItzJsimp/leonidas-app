import { describe, expect, it } from "vite-plus/test";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";

import { resolveNewChatFallback } from "./newChatFallback";

const NOW = Date.parse("2026-12-26T12:00:00.000Z");
const claude = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "claude-opus-5-6" };
const codex = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-6.1-sol" };

const usage = (id: string, usedPercent: number, resetsAt: string): ServerProviderUsageWindow => ({
  id,
  kind: "other",
  label: id,
  usedPercent,
  resetsAt,
});
const provider = (
  driver: string,
  windows: ServerProviderUsageWindow[],
  enabled = true,
): ServerProvider => ({
  instanceId: ProviderInstanceId.make(driver),
  driver: ProviderDriverKind.make(driver),
  enabled,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-26T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
  usageLimits: { checkedAt: "2026-12-26T00:00:00.000Z", windows },
});
const resolve = (claudeWindows: ServerProviderUsageWindow[], codexProvider: ServerProvider) =>
  resolveNewChatFallback({
    usual: claude,
    fallback: codex,
    providers: [provider("claudeAgent", claudeWindows), codexProvider],
    nowMs: NOW,
  });

describe("resolveNewChatFallback", () => {
  const free = provider("codex", []);

  it("uses the fallback until the last full window resets", () => {
    const windows = [
      usage("five_hour", 100, "2026-12-26T14:00:00.000Z"),
      usage("seven_day", 100, "2026-12-29T00:00:00.000Z"),
    ];
    expect(resolve(windows, free)).toEqual({
      usual: claude,
      fallback: codex,
      resetsAt: "2026-12-29T00:00:00.000Z",
    });
  });

  it("keeps the usual model while it has usage, after a reset, or when another model is full", () => {
    expect(resolve([usage("five_hour", 99, "2026-12-26T14:00:00.000Z")], free)).toBeNull();
    expect(resolve([usage("five_hour", 100, "2026-12-26T11:00:00.000Z")], free)).toBeNull();
    expect(resolve([usage("seven_day_sonnet", 100, "2026-12-29T00:00:00.000Z")], free)).toBeNull();
  });

  it("keeps the usual model when the fallback cannot run", () => {
    const full = [usage("five_hour", 100, "2026-12-26T14:00:00.000Z")];
    expect(resolve(full, provider("codex", full))).toBeNull();
    expect(resolve(full, provider("codex", [], false))).toBeNull();
  });
});
