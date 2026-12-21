import type { CacheWarningCategory } from "@t3tools/client-runtime/cache-awareness";
import { useClientSettings, useUpdateClientSettings } from "../../hooks/useSettings";
import { Switch } from "../ui/switch";
import { SettingsRow } from "./settingsLayout";

const CATEGORIES: readonly CacheWarningCategory[] = [
  "model",
  "account",
  "configuration",
  "context",
  "expiry",
  "reuse-drop",
];

/** One switch for every cache warning. A person can still mute one kind from its own notice. */
export function CacheSettings() {
  const muted = useClientSettings((s) => s.cacheMutedWarnings);
  const update = useUpdateClientSettings();
  return (
    <SettingsRow
      title="Cache warnings"
      description="Warn in a chat before a change would lose its saved prompt and cost more. Applies across chats on this device. Cache status stays visible."
      control={
        <Switch
          aria-label="Cache warnings"
          checked={CATEGORIES.some((category) => !muted.includes(category))}
          onCheckedChange={(checked) => {
            void update({ cacheMutedWarnings: checked ? [] : [...CATEGORIES] });
          }}
        />
      }
    />
  );
}
