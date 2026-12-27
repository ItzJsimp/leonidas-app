import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { voiceLimitQuery } from "~/state/taskBoard";

import { AdvancedSettings } from "./AdvancedSettings";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { VoiceLimitEditor } from "./VoiceLimitEditor";

export function VoiceLimitRow() {
  const environmentId = usePrimaryEnvironmentId();
  const voiceLimit = useEnvironmentQuery(
    environmentId ? voiceLimitQuery({ environmentId, input: {} }) : null,
  );
  if (voiceLimit.data === null && !voiceLimit.error) return null;
  return (
    <AdvancedSettings ids={["voice-throttle"]}>
      <SettingsRow
        {...searchableSetting("voice-throttle")}
        description={
          voiceLimit.data === null
            ? "Voice is unavailable."
            : "Seconds between two voice messages from one source. Zero turns the limit off."
        }
        control={
          voiceLimit.data === null ? undefined : (
            <VoiceLimitEditor
              environmentId={environmentId}
              seconds={voiceLimit.data}
              onSaved={voiceLimit.refresh}
            />
          )
        }
      />
    </AdvancedSettings>
  );
}
