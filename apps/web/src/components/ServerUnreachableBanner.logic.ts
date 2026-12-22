import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";

/** The grace period to wait before the banner shows, or null when the server is reachable. */
export function serverUnreachableWarningPhase(
  phase: EnvironmentConnectionPhase | null,
): "connecting" | "reconnecting" | null {
  return phase === "connecting" || phase === "reconnecting" ? phase : null;
}
