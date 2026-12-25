import type * as CodexSchema from "effect-codex-app-server/schema";

/**
 * The text of an approval: what the user allows comes first, Codex's own reason after it. The
 * reason alone would ask the user to allow something they cannot see.
 */
export function withReason(
  subject: string | null | undefined,
  reason: string | null | undefined,
): string | undefined {
  const what = subject?.trim();
  const why = reason?.trim();
  if (!what) return why || undefined;
  return why && why !== what ? `${what}\n\nReason: ${why}` : what;
}

export function codexCommandApprovalPrompt(
  payload: Pick<
    CodexSchema.CommandExecutionRequestApprovalParams,
    "command" | "reason" | "networkApprovalContext"
  >,
): string | undefined {
  const network = payload.networkApprovalContext;
  const subject = [
    payload.command?.trim(),
    network && `connect to ${network.protocol}://${network.host}`,
  ]
    .filter(Boolean)
    .join("\n");
  return withReason(subject, payload.reason);
}

export function codexPermissionsApprovalPrompt(
  payload: Pick<CodexSchema.PermissionsRequestApprovalParams, "permissions" | "reason">,
): string | undefined {
  const { fileSystem, network } = payload.permissions;
  const subject = [
    ...(fileSystem?.write ?? []).map((path) => `write ${path}`),
    ...(fileSystem?.read ?? []).map((path) => `read ${path}`),
    ...(network?.enabled ? ["use the network"] : []),
  ].join("\n");
  return withReason(subject, payload.reason);
}
