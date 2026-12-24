import { Switch } from "../ui/switch";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { useSettingsScope } from "./SettingsScopeContext";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

/** The Labs switch for the Project chat. Off by default. */
export function ProjectChatSetting() {
  const { scope, target } = useSettingsScope();
  const enabled = useScopedSettings((settings) => settings.projectChatEnabled);
  const mixed = useScopedSettingsMixed(["projectChatEnabled"]);
  const update = useUpdateScopedSettings();
  const machineScope = scope.kind !== "project" && scope.kind !== "checkout";
  return (
    <SettingsRow
      serverScoped
      settingKeys={["projectChatEnabled"]}
      {...searchableSetting("project-chat")}
      description="Each project gets one main chat: the next one you start in it. Opening the project takes you there."
      control={
        <Switch
          aria-label="Project chat"
          mixed={mixed}
          checked={mixed ? false : enabled}
          disabled={!target || !machineScope}
          onCheckedChange={(value) => update({ projectChatEnabled: value })}
        />
      }
    />
  );
}
