import { usePrimarySettings, useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useOptionalSettingsScope } from "./SettingsScopeContext";

/**
 * "Show advanced settings". The value lives on the server, so every device that uses it agrees.
 * The hosted app has no main computer and uses the computer in the settings scope.
 */
export function useAdvancedSettingsSwitch() {
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const primaryValue = usePrimarySettings((settings) => settings.showAdvancedSettings);
  const scoped = useOptionalSettingsScope()?.environment ?? null;
  const environmentId = primaryEnvironmentId ?? scoped?.environmentId ?? null;
  const update = useUpdateEnvironmentSettings(environmentId);
  return {
    available: environmentId !== null,
    showAdvanced:
      primaryEnvironmentId === null
        ? (scoped?.serverConfig?.settings.showAdvancedSettings ?? false)
        : primaryValue,
    setShowAdvanced: (showAdvancedSettings: boolean) => update({ showAdvancedSettings }),
  };
}
