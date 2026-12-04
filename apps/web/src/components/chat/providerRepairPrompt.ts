import type { ProviderReadiness, ServerProvider } from "@t3tools/contracts";

/** A paste-ready prompt for an agent, for the problems the built-in repair cannot fix. */
export function buildProviderRepairPrompt(
  provider: ServerProvider,
  readiness: ProviderReadiness,
): string {
  const isCodex = provider.driver === "codex";
  const cli = isCodex ? "codex" : "the provider CLI";
  const reinstall = isCodex ? ", for example with `npm install -g @openai/codex@latest`" : "";
  const probe = provider.message?.split("\n").slice(0, 3).join("\n") || "No probe message.";
  const steps =
    readiness.code === "cli_broken"
      ? [
          `Run \`${cli} --version\`. Expect a version number.`,
          `If it fails, reinstall the CLI${reinstall}. Then run \`${cli} --version\` again.`,
          `In Leonidas, open Settings > AI services > ${provider.displayName}, then click Check again.`,
        ]
      : readiness.action === "sign_in"
        ? [
            `In Leonidas, open ${provider.displayName} settings and sign in, then click Check again.`,
          ]
        : [
            `Run \`${cli} --version\` and read the output.`,
            "Fix the cause in the probe message, then click Check again.",
          ];
  return [
    `Fix the "${provider.displayName}" AI account in Leonidas.`,
    `Problem: ${readiness.reason}.`,
    `Account: driver ${provider.driver}, id ${provider.instanceId}.`,
    `Probe message:\n${probe}`,
    "Steps:",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "Change only this account. Do not delete files or change other accounts. Report each command and its output.",
  ].join("\n");
}
