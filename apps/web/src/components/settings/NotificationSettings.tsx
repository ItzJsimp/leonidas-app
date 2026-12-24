import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import type { NotificationMode } from "@t3tools/contracts";
import { useState } from "react";

import {
  hasDesktopNotifications,
  hasNotificationSound,
  unlockNotificationAudio,
} from "../../threadNotifications";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

const NOTIFICATION_CHOICE_LABELS = {
  off: "Off",
  "in-app": "In app",
  desktop: "Desktop",
  "desktop-sound": "Desktop with sound",
  // An older choice: it stays selected for people who have it, and it is not offered to others.
  sound: "Sound only",
} as const;
type NotificationChoice = keyof typeof NOTIFICATION_CHOICE_LABELS;

const NOTIFICATION_CHOICES: Readonly<
  Record<
    NotificationChoice,
    { readonly notificationMode: NotificationMode; readonly inAppNotificationsEnabled: boolean }
  >
> = {
  off: { notificationMode: "off", inAppNotificationsEnabled: false },
  "in-app": { notificationMode: "off", inAppNotificationsEnabled: true },
  desktop: { notificationMode: "notifications", inAppNotificationsEnabled: true },
  "desktop-sound": { notificationMode: "notifications-and-sound", inAppNotificationsEnabled: true },
  sound: { notificationMode: "sound", inAppNotificationsEnabled: true },
};

export function notificationChoice(mode: NotificationMode, inApp: boolean): NotificationChoice {
  if (mode === "notifications-and-sound") return "desktop-sound";
  if (mode === "notifications") return "desktop";
  if (mode === "sound") return "sound";
  return inApp ? "in-app" : "off";
}

export function NotificationSettings() {
  const mode = useScopedSettings((settings) => settings.notificationMode);
  const inApp = useScopedSettings((settings) => settings.inAppNotificationsEnabled);
  const choice = notificationChoice(mode, inApp);
  const updateSettings = useUpdateScopedSettings();
  const [permissionMessage, setPermissionMessage] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);

  return (
    <SettingsRow
      {...searchableSetting("thread-notifications")}
      description={
        permissionMessage ??
        "When a chat finishes, fails, or needs permission. Applies to this device while Leonidas is open."
      }
      control={
        <Select
          value={choice}
          disabled={requesting}
          onValueChange={async (value) => {
            const patch = value === null ? undefined : NOTIFICATION_CHOICES[value];
            if (!patch) return;
            setPermissionMessage(null);
            if (hasNotificationSound(patch.notificationMode)) unlockNotificationAudio();
            if (hasDesktopNotifications(patch.notificationMode)) {
              if (typeof Notification === "undefined" || !window.isSecureContext) {
                setPermissionMessage(
                  "Notifications need a supported browser with HTTPS, or the desktop app. You can still choose In app.",
                );
                return;
              }
              setRequesting(true);
              const permission = await settlePromise(() => Notification.requestPermission());
              setRequesting(false);
              if (permission._tag === "Failure") {
                setPermissionMessage(
                  "This browser cannot show notifications. You can still choose In app.",
                );
                return;
              }
              if (permission.value !== "granted") {
                setPermissionMessage(
                  "Allow notifications in your browser or system settings, then choose this option again. In app still works.",
                );
                return;
              }
            }
            updateSettings(patch);
          }}
        >
          <SelectTrigger size="sm" className="w-full sm:w-56" aria-label="Notifications">
            <SelectValue>{NOTIFICATION_CHOICE_LABELS[choice]}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {Object.entries(NOTIFICATION_CHOICE_LABELS)
              .filter(([value]) => value !== "sound" || choice === "sound")
              .map(([value, label]) => (
                <SelectItem key={value} hideIndicator value={value}>
                  {label}
                </SelectItem>
              ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}

export function NotificationQuietHoursSettings() {
  const enabled = useScopedSettings((settings) => settings.notificationQuietHoursEnabled);
  const start = useScopedSettings((settings) => settings.notificationQuietHoursStart);
  const end = useScopedSettings((settings) => settings.notificationQuietHoursEnd);
  const updateSettings = useUpdateScopedSettings();

  return (
    <SettingsRow
      {...searchableSetting("notification-quiet-hours")}
      description="Silence sounds and system alerts between these times. In-app toasts still appear."
      control={
        <div className="flex items-center gap-2">
          {enabled ? (
            <>
              <Input
                type="time"
                size="sm"
                className="w-28"
                value={start}
                aria-label="Quiet hours start"
                onChange={(event) => {
                  if (event.currentTarget.value) {
                    updateSettings({ notificationQuietHoursStart: event.currentTarget.value });
                  }
                }}
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="time"
                size="sm"
                className="w-28"
                value={end}
                aria-label="Quiet hours end"
                onChange={(event) => {
                  if (event.currentTarget.value) {
                    updateSettings({ notificationQuietHoursEnd: event.currentTarget.value });
                  }
                }}
              />
            </>
          ) : null}
          <Switch
            checked={enabled}
            onCheckedChange={(checked) =>
              updateSettings({ notificationQuietHoursEnabled: checked })
            }
            aria-label="Quiet hours"
          />
        </div>
      }
    />
  );
}

export function NotificationVolumeSettings() {
  const volume = useScopedSettings((settings) => settings.notificationVolume);
  const mode = useScopedSettings((settings) => settings.notificationMode);
  const updateSettings = useUpdateScopedSettings();
  if (!hasNotificationSound(mode)) return null;

  return (
    <SettingsRow
      {...searchableSetting("notification-volume")}
      description="How loud notification sounds play on this device."
      control={
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={volume}
            aria-label="Notification volume"
            className="w-32 accent-primary"
            onChange={(event) =>
              updateSettings({ notificationVolume: Number(event.currentTarget.value) })
            }
          />
          <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">
            {volume}%
          </span>
        </div>
      }
    />
  );
}
