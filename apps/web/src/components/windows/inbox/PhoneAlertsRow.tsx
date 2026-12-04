import { useEffect, useState } from "react";

import { Switch } from "~/components/ui/switch";
import {
  askPushPermission,
  currentPushSubscription,
  phoneAlertsSupport,
  subscribeToPush,
} from "~/lib/phoneAlerts";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { pushKey, pushSubscribe } from "~/state/phoneAlerts";
import { useAtomCommand } from "~/state/use-atom-command";

import { SettingRow } from "./SettingRow";

/** Alerts while the app is closed. A phone needs the Home Screen app; the switch asks the browser. */
export function PhoneAlertsRow() {
  const environmentId = usePrimaryEnvironmentId();
  const runKey = useAtomCommand(pushKey, { reportFailure: false });
  const runSubscribe = useAtomCommand(pushSubscribe, { reportFailure: false });
  const support = phoneAlertsSupport();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (support !== "ready") return;
    void currentPushSubscription().then((subscription) => setOn(subscription !== null));
  }, [support]);

  if (support === "unsupported") return null;

  const toggle = async (checked: boolean) => {
    if (environmentId === null) return;
    setBusy(true);
    setNote(null);
    try {
      if (!checked) {
        const subscription = await currentPushSubscription();
        if (subscription) {
          await runSubscribe({
            environmentId,
            input: { endpoint: subscription.endpoint, remove: true },
          });
          await subscription.unsubscribe();
        }
        setOn(false);
        return;
      }
      // Ask first: iOS only shows the prompt while the tap is fresh.
      if (!(await askPushPermission())) {
        setNote("Alerts are blocked. Turn them on for Leonidas in iPhone Settings.");
        return;
      }
      const key = await runKey({ environmentId, input: {} });
      if (key._tag !== "Success") throw new Error("The server did not give a key.");
      const subscription = await subscribeToPush(key.value.publicKey);
      const saved = await runSubscribe({
        environmentId,
        input: { endpoint: subscription.endpoint },
      });
      if (saved._tag !== "Success") throw new Error("The server did not save this phone.");
      setOn(true);
    } catch (error) {
      setNote(
        `Could not turn alerts on: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingRow
      title="Alerts on this phone"
      description={
        support === "needs-home-screen"
          ? "Add Leonidas to your Home Screen first. Then open it from there and turn this on."
          : "Get an alert when an agent waits on you or a run fails, even with the app closed."
      }
      note={note}
    >
      <Switch
        checked={on}
        disabled={busy || support !== "ready" || environmentId === null}
        onCheckedChange={(checked) => void toggle(checked)}
        aria-label="Alerts on this phone"
      />
    </SettingRow>
  );
}
