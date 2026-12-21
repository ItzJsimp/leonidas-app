import { useEffect, useState } from "react";

import { usePrimaryEnvironment } from "../state/environments";
import { scheduleEnvironmentReconnectWarning } from "./ChatView.logic";
import { serverUnreachableWarningPhase } from "./ServerUnreachableBanner.logic";
import {
  ConnectionStatusDot,
  connectionPhaseDotClassName,
  connectionPhasePingClassName,
} from "./ConnectionStatusDot";

/** One shell-wide notice while the local server does not answer. It clears on reconnect. */
export function ServerUnreachableBanner() {
  const phase = usePrimaryEnvironment()?.connection.phase ?? null;
  const warningPhase = serverUnreachableWarningPhase(phase);
  // Keyed by phase, like ChatView, so a new phase starts a fresh grace period.
  const [elapsedPhase, setElapsedPhase] = useState<string | null>(null);
  useEffect(() => {
    if (warningPhase === null) return;
    const cancel = scheduleEnvironmentReconnectWarning(
      () => setElapsedPhase(warningPhase),
      warningPhase,
    );
    return () => {
      cancel();
      // A later outage waits out its own grace period.
      setElapsedPhase(null);
    };
  }, [warningPhase]);
  if (warningPhase === null || elapsedPhase !== warningPhase || phase === null) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.25rem)] z-50 md:top-2 flex justify-center px-3"
    >
      <div className="flex max-w-full items-center gap-2 rounded-full border border-warning/40 bg-background px-3 py-1.5 text-sm text-foreground shadow-md">
        <ConnectionStatusDot
          dotClassName={connectionPhaseDotClassName(phase)}
          pingClassName={connectionPhasePingClassName(phase)}
        />
        <span>Cannot reach Leonidas on this computer. Retrying...</span>
      </div>
    </div>
  );
}
