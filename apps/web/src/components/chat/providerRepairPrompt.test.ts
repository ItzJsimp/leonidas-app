import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderReadiness,
  type ServerProvider,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import { buildProviderRepairPrompt } from "./providerRepairPrompt";

const provider: ServerProvider = {
  instanceId: ProviderInstanceId.make("codex_work"),
  driver: ProviderDriverKind.make("codex"),
  displayName: "Codex (Work)",
  enabled: true,
  installed: true,
  version: null,
  status: "error",
  auth: { status: "unknown" },
  checkedAt: "2026-12-03T12:00:00Z",
  models: [],
  slashCommands: [],
  skills: [],
  message: "Codex app-server provider probe failed: Missing optional dependency.",
};

describe("buildProviderRepairPrompt", () => {
  it("gives the reinstall steps for a CLI that cannot start", () => {
    const readiness: ProviderReadiness = {
      color: "red",
      code: "cli_broken",
      reason: "CLI cannot start",
      action: "install",
    };
    const prompt = buildProviderRepairPrompt(provider, readiness);

    expect(prompt).toContain('Fix the "Codex (Work)" AI account in Leonidas.');
    expect(prompt).toContain("Problem: CLI cannot start.");
    expect(prompt).toContain("npm install -g @openai/codex@latest");
    expect(prompt).toContain("Missing optional dependency");
    expect(prompt).not.toContain(String.fromCharCode(0x2014));
  });

  it("tells the agent to sign in when the account is signed out", () => {
    const readiness: ProviderReadiness = {
      color: "red",
      code: "signed_out",
      reason: "Signed out",
      action: "sign_in",
    };
    expect(buildProviderRepairPrompt(provider, readiness)).toContain("sign in");
  });
});
