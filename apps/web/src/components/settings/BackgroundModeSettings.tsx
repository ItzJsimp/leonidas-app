import { useEffect, useState } from "react";

import { Switch } from "../ui/switch";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

type BackgroundModeState = { supported: boolean; enabled: boolean };

/** Settings → keep running with no window open. Hidden on the web and on a Mac. */
export function BackgroundModeSettings() {
  const bridge = typeof window === "undefined" ? undefined : window.desktopBridge?.backgroundMode;
  const [state, setState] = useState<BackgroundModeState | null>(null);

  useEffect(() => {
    if (!bridge) return;
    let cancelled = false;
    void bridge
      .getState()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [bridge]);

  if (!bridge || !state?.supported) return null;
  return (
    <SettingsRow
      {...searchableSetting("keep-running-in-background")}
      description="Closing the window keeps scheduled tasks and your phone connection working. To stop Leonidas, choose Quit on its tray icon. It always stays on while an agent is on duty."
      control={
        <Switch
          checked={state.enabled}
          onCheckedChange={(checked) => {
            void bridge
              .setEnabled(checked)
              .then(setState)
              .catch(() => undefined);
          }}
          aria-label="Keep running in the background"
        />
      }
    />
  );
}
