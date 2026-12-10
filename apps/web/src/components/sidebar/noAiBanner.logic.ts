import { getProviderReadiness, type ServerProvider } from "@t3tools/contracts";

/**
 * True when an account is signed in but no enabled provider can run a chat. With no account at
 * all, the composer button already says so, so the banner stays hidden.
 */
export function shouldShowNoAiBanner(
  providers: ReadonlyArray<ServerProvider>,
  nowMs: number,
): boolean {
  const enabled = providers.filter((provider) => provider.enabled);
  if (!enabled.some((provider) => provider.auth.status === "authenticated")) return false;
  if (enabled.some((provider) => getProviderReadiness(provider, { nowMs }).code === "unchecked"))
    return false;
  return !enabled.some((provider) => getProviderReadiness(provider, { nowMs }).color === "green");
}
