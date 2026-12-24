import { useEffect } from "react";

import { useDutiesStatus } from "~/components/taskBoard/dutyRuns";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { dutiesSetPaused } from "~/state/duties";
import { useAtomCommand } from "~/state/use-atom-command";

const PAUSE_ACTION = "duties-toggle-pause";

/** A 32 px dot: green while running, red when blocked, grey otherwise, with the count in it. */
function trayImage(running: number, blocked: number, paused: boolean): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const count = blocked > 0 ? blocked : running;
  context.fillStyle = paused
    ? "#8b8d98"
    : blocked > 0
      ? "#e5484d"
      : running > 0
        ? "#30a46c"
        : "#6e56cf";
  context.beginPath();
  context.arc(16, 16, 15, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "white";
  context.font = '600 20px "Segoe UI", sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(paused ? "II" : count > 9 ? "9+" : String(count), 16, 17);
  return canvas.toDataURL("image/png");
}

/** Pushes Duty status to the desktop tray and turns the tray toggle or hotkey into the pause switch. */
export function DutyTrayCoordinator() {
  // Only the desktop app has a tray, so a browser client never polls for it.
  return window.desktopBridge?.setDutyTray ? <DutyTray /> : null;
}

function DutyTray() {
  const bridge = window.desktopBridge;
  const status = useDutiesStatus().data;
  const environmentId = usePrimaryEnvironmentId();
  const setPaused = useAtomCommand(dutiesSetPaused, { reportFailure: false });
  const currentlyPaused = status?.paused ?? false;

  useEffect(
    () =>
      bridge?.onMenuAction((action) => {
        if (action === PAUSE_ACTION && environmentId) {
          void setPaused({ environmentId, input: { paused: !currentlyPaused } });
        }
      }),
    [bridge, environmentId, currentlyPaused, setPaused],
  );

  const loaded = status != null;
  const active = status?.duties.some((duty) => duty.onDuty) === true;
  const running = status?.runs.length ?? 0;
  const blocked = status?.blocked ?? 0;
  const paused = status?.paused ?? false;
  useEffect(() => {
    // Until the status loads, the desktop app keeps what it knew: a null image would tell it that no
    // agent is on duty, and closing the window would then quit.
    if (!bridge?.setDutyTray || !loaded) return;
    // With no agent on duty the tray icon goes away.
    const image = active ? trayImage(running, blocked, paused) : null;
    void bridge.setDutyTray({ running, blocked, paused, image });
  }, [bridge, loaded, active, running, blocked, paused]);

  return null;
}
