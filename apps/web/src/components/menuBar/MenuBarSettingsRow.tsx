import { Switch } from "../ui/switch";
import { SettingsRow } from "../settings/settingsLayout";
import { useMenuBarHidden } from "./useMenuBarHidden";

export function MenuBarSettingsRow() {
  const [hidden, setHidden] = useMenuBarHidden();
  return (
    <SettingsRow
      title="Show menu bar"
      description="The File, Edit, View menus at the top. Press Alt to show or hide it."
      control={
        <Switch
          aria-label="Show menu bar"
          checked={!hidden}
          onCheckedChange={(checked) => setHidden(!checked)}
        />
      }
    />
  );
}
