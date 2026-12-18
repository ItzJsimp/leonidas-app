import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useState } from "react";

import { toastManager } from "~/components/ui/toast";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { imagesAgentApproval, imagesSetAgentApproval } from "~/state/images";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";

import { Switch } from "../ui/switch";
import { SettingsRow } from "./settingsLayout";

export function ImageApprovalSetting() {
  const environmentId = usePrimaryEnvironmentId();
  const approval = useEnvironmentQuery(
    environmentId === null ? null : imagesAgentApproval({ environmentId, input: {} }),
  );
  const runSetApproval = useAtomCommand(imagesSetAgentApproval, { reportFailure: false });
  const [saving, setSaving] = useState(false);

  const onCheckedChange = async (required: boolean) => {
    if (environmentId === null) return;
    setSaving(true);
    try {
      const outcome = await runSetApproval({ environmentId, input: { required } });
      if (outcome._tag === "Failure") throw squashAtomCommandFailure(outcome);
      approval.refresh();
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Could not change image approval",
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsRow
      id="image-approval"
      title="Image approval"
      description="Ask once per chat before an agent makes images. A model install always asks."
      control={
        <Switch
          checked={approval.data?.required ?? true}
          disabled={saving || environmentId === null}
          aria-label="Ask before an agent makes an image"
          onCheckedChange={(checked) => void onCheckedChange(Boolean(checked))}
        />
      }
    />
  );
}
