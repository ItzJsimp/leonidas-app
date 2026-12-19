import type { ReleaseControlAction, ReleaseControlResult } from "@t3tools/contracts";
import { useEffect, useState } from "react";

import { useDesktopUpdateState } from "../../state/desktopUpdate";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { SettingsRow } from "./settingsLayout";

/** Dev only: steer the release batch. Renders nothing without the desktop bridge or a staged local build. */
export function ReleaseBatchRow() {
  const bridge = typeof window === "undefined" ? undefined : window.desktopBridge;
  const runningLocalSha = useDesktopUpdateState()?.runningLocalSha;
  const [result, setResult] = useState<ReleaseControlResult | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmShip, setConfirmShip] = useState(false);
  const active = Boolean(runningLocalSha) && typeof bridge?.releaseControl === "function";

  const run = (action: ReleaseControlAction) => {
    if (!bridge?.releaseControl || pending) return;
    setPending(true);
    setConfirmShip(false);
    void bridge
      .releaseControl(action)
      .then(setResult)
      .catch((error: unknown) =>
        setResult((prev) => ({
          paused: prev?.paused ?? false,
          waiting: prev?.waiting ?? null,
          message: error instanceof Error ? error.message : "Release control failed.",
        })),
      )
      .finally(() => setPending(false));
  };

  useEffect(() => {
    if (!active || !bridge?.releaseControl) return;
    let cancelled = false;
    void bridge
      .releaseControl("status")
      .then((next) => {
        if (!cancelled) setResult(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [active, bridge]);

  if (!active) return null;
  return (
    <SettingsRow
      title="Release batch"
      description={
        result
          ? `${result.waiting === null ? "Unknown" : result.waiting} commits waiting. ${result.message}`
          : "Reading status."
      }
      status={
        <Badge variant={result?.paused ? "warning" : "success"}>
          {result?.paused ? "paused" : "running"}
        </Badge>
      }
      control={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending || !result}
            onClick={() => run(result?.paused ? "resume" : "pause")}
          >
            {result?.paused ? "Resume" : "Pause"}
          </Button>
          <Button
            size="sm"
            variant={confirmShip ? "destructive" : "outline"}
            disabled={pending}
            onClick={() => (confirmShip ? run("ship_now") : setConfirmShip(true))}
          >
            {confirmShip ? "Confirm ship" : "Ship now"}
          </Button>
        </div>
      }
    />
  );
}
