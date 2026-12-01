import {
  ClaudeSettings,
  CodexSettings,
  type ExecutionEnvironmentPlatformOs,
  getProviderReadiness,
  type ModelSelection,
  type ServerProvider,
  type ServerSettings,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { getDefaultProviderInstanceModel } from "../providerInstances";

const decodeClaudeSettings = Schema.decodeUnknownOption(ClaudeSettings);
const decodeCodexSettings = Schema.decodeUnknownOption(CodexSettings);
const SAFE_SHELL_BINARY_PATTERN = /^[A-Za-z0-9_./:\\-]+$/;

function quoteProviderBinary(
  binaryPath: string,
  fallback: string,
  platform: ExecutionEnvironmentPlatformOs,
): string {
  if (
    SAFE_SHELL_BINARY_PATTERN.test(binaryPath) &&
    (platform === "windows" || !binaryPath.includes("\\"))
  ) {
    return binaryPath;
  }
  if (platform === "windows") return `& '${binaryPath.replaceAll("'", "''")}'`;
  if (platform === "darwin" || platform === "linux") {
    if (binaryPath.startsWith("~/") || binaryPath.startsWith("~\\")) {
      return `~/'${binaryPath.slice(2).replaceAll("'", `'"'"'`)}'`;
    }
    return `'${binaryPath.replaceAll("'", `'"'"'`)}'`;
  }
  return fallback;
}

export function getOnboardingProviderState(provider: ServerProvider | undefined) {
  if (provider === undefined) return "checking";
  if (!provider.enabled || provider.status === "disabled") return "disabled";
  if (!provider.installed && provider.status === "warning" && provider.auth.status === "unknown")
    return "checking";
  if (!provider.installed) return "install";
  if (provider.auth.status === "unauthenticated") return "signIn";
  if (provider.status === "ready") return "ready";
  return "attention";
}

const PROVIDER_STATE_PRIORITY = {
  checking: 0,
  disabled: 1,
  install: 2,
  attention: 3,
  signIn: 4,
  ready: 5,
} as const;

export function selectOnboardingProvidersByDriver(
  providers: ReadonlyArray<ServerProvider> | null | undefined,
) {
  const providersByDriver = new Map<string, ServerProvider>();

  for (const provider of providers ?? []) {
    const existing = providersByDriver.get(provider.driver);
    if (
      existing === undefined ||
      PROVIDER_STATE_PRIORITY[getOnboardingProviderState(provider)] >
        PROVIDER_STATE_PRIORITY[getOnboardingProviderState(existing)]
    ) {
      providersByDriver.set(provider.driver, provider);
    }
  }

  return providersByDriver;
}

/**
 * Neither needs Node or npm, and both land in the paths the server's provider
 * maintenance recognizes as native, so the one-click updater in Settings keeps
 * working after install.
 */
/**
 * Windows Claude install in one terminal line. The installer adds claude to
 * the user PATH but not to this session, so the line refreshes PATH from the
 * registry. It does not sign in: the Claude card starts the browser sign-in
 * by itself when the install ends, so the user types nothing.
 */
export const CLAUDE_WINDOWS_INSTALL_COMMAND = [
  "irm https://claude.ai/install.ps1 | iex",
  "$env:Path = [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine')",
  "Write-Host 'Claude is installed. Leonidas opens the sign-in page next.'",
].join("; ");

const NATIVE_INSTALL_COMMANDS = {
  claudeAgent: {
    windows: CLAUDE_WINDOWS_INSTALL_COMMAND,
    posix: "curl -fsSL https://claude.ai/install.sh | bash",
  },
  codex: {
    windows: "irm https://chatgpt.com/codex/install.ps1 | iex",
    posix: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
  },
} as const;

export function resolveOnboardingProviderInstallCommand(
  driver: keyof typeof NATIVE_INSTALL_COMMANDS,
  platform: ExecutionEnvironmentPlatformOs,
): string {
  const commands = NATIVE_INSTALL_COMMANDS[driver];
  return platform === "windows" ? commands.windows : commands.posix;
}

export function resolveOnboardingProviderLoginCommand(
  provider: ServerProvider,
  settings: ServerSettings,
  platform: ExecutionEnvironmentPlatformOs,
): string {
  const instance = settings.providerInstances[provider.instanceId];

  if (provider.driver === "claudeAgent") {
    const config = decodeClaudeSettings(instance?.config ?? {});
    const binaryPath = Option.isSome(config) ? config.value.binaryPath : "claude";
    return `${quoteProviderBinary(binaryPath, "claude", platform)} auth login`;
  }

  if (provider.driver === "codex") {
    const config = decodeCodexSettings(instance?.config ?? {});
    const binaryPath = Option.isSome(config) ? config.value.binaryPath : "codex";
    return `${quoteProviderBinary(binaryPath, "codex", platform)} login`;
  }

  return provider.driver;
}

/** Copy for the Agents step footer: warns when no computer has a ready agent. */
export function describeAgentsStepContinue(hasReadyAgent: boolean): {
  readonly label: string;
  readonly note: string | null;
} {
  return hasReadyAgent
    ? { label: "Continue", note: null }
    : {
        label: "Continue without an AI",
        note: "No AI is ready yet. You can continue, but chats and the AIOS setup need one AI.",
      };
}

/** Same quota decision the model picker shows: a usage window is used up and has not reset. */
export function isOnboardingProviderAtQuota(provider: ServerProvider, nowMs: number): boolean {
  return getProviderReadiness(provider, { nowMs }).code === "quota_reached";
}

/**
 * The account and model Ask starts a chat with: the Settings default when its account is ready
 * and under its limit, else the first such account's default model. Null when none can take it.
 */
export function chooseOnboardingChatSelection(
  providers: ReadonlyArray<ServerProvider>,
  settingsDefault: ModelSelection | null,
  nowMs: number,
): ModelSelection | null {
  const usable = providers.filter(
    (provider) =>
      getOnboardingProviderState(provider) === "ready" &&
      !isOnboardingProviderAtQuota(provider, nowMs),
  );
  if (
    settingsDefault &&
    usable.some((provider) => provider.instanceId === settingsDefault.instanceId)
  ) {
    return settingsDefault;
  }
  for (const provider of usable) {
    const model = getDefaultProviderInstanceModel(providers, provider.instanceId);
    if (model !== undefined) return { instanceId: provider.instanceId, model };
  }
  return null;
}
