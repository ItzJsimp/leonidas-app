import {
  type ClientSettings,
  type ClientSettingsPatch,
  DEFAULT_CLIENT_SETTINGS,
} from "@t3tools/contracts/settings";
import * as Equal from "effect/Equal";

import { searchableSetting, type SettingsSearchItemId } from "./settingsSearch";

type DeviceSettingKey = keyof ClientSettings;

type DeviceSettingDefinition = (
  | {
      /** The settings row that shows it. Keys with the same row reset together. */ readonly row: SettingsSearchItemId;
    }
  | { /** Its name, when no row with a search entry shows it. */ readonly title: string }
  | {
      /**
       * Why no reset touches it. `content`: the user made it. `record`: the app keeps it for
       * itself. `unused`: only old files still hold it.
       */
      readonly keep: "content" | "record" | "unused";
    }
) & {
  /** Belongs to this machine or its accounts, so an exported settings file leaves it out. */
  readonly leaveOutOfFile?: true;
};

/** Every device setting, in the order the restore dialog names them. */
const DEVICE_SETTINGS: Readonly<Record<DeviceSettingKey, DeviceSettingDefinition>> = {
  fontFamilySans: { row: "interface-font" },
  fontSizeInterface: { row: "interface-font" },
  fontFamilyComposer: { row: "prompt-font" },
  fontSizePrompt: { row: "prompt-font" },
  fontFamilyCode: { row: "code-font" },
  fontSizeCode: { row: "code-font" },
  fontFamilyTerminal: { row: "terminal-font" },
  fontSizeTerminal: { row: "terminal-font" },
  fontSmoothing: { row: "font-smoothing" },
  appearanceContrast: { row: "setting-appearance-contrast" },
  glassOpacity: { row: "setting-glass-opacity" },
  environmentIdentificationMode: { row: "environment-identification" },
  chatWidth: { row: "chat-width" },
  sharedPanelWidth: { row: "shared-panel-width" },
  calmMotion: { row: "calm-motion" },
  panelAnimationDurationMs: { row: "calm-motion" },
  alwaysAnimate: { row: "always-animate" },
  wordHelpLevel: { row: "word-help" },
  wordWrap: { row: "word-wrap" },
  diffColorScheme: { row: "diff-color-scheme" },
  diffIgnoreWhitespace: { row: "hide-whitespace-changes" },
  diffFilesCollapsed: { row: "default-diff-file-state" },
  diffLayout: { title: "Side-by-side changes" },
  proactivePanelsEnabled: { row: "proactive-panels" },

  timestampFormat: { row: "time-format" },
  confirmQuit: { row: "quit-confirmation" },
  greetingName: { keep: "content" },

  notificationMode: { row: "thread-notifications" },
  inAppNotificationsEnabled: { row: "thread-notifications" },
  notificationQuietHoursEnabled: { row: "notification-quiet-hours" },
  notificationQuietHoursStart: { row: "notification-quiet-hours" },
  notificationQuietHoursEnd: { row: "notification-quiet-hours" },
  notificationVolume: { row: "notification-volume" },
  mailNotificationsEnabled: { title: "Mail notifications" },
  cacheMutedWarnings: { row: "cache-warnings" },
  cacheNoticesSnoozedUntil: { row: "cache-warnings" },

  sendShortcut: { row: "send-shortcut" },
  followUpBehavior: { row: "follow-up-behavior" },
  composerRichTextEnabled: { row: "composer-rich-text" },
  composerCollapseOnScroll: { row: "composer-collapse" },
  composerPromptPredictionEnabled: { row: "prompt-prediction" },
  defaultReasoningEffort: { row: "default-reasoning-effort" },
  agentActivity: { row: "agent-activity" },
  toolCallVisibility: { row: "tool-call-visibility" },
  openThreadsAtLastUserMessage: { row: "open-chats-at-last-message" },
  skillFolders: { keep: "content" },
  detailsPanelSectionOrder: { keep: "content" },
  detailsPanelFoldedSections: { keep: "content" },

  sidebarProjectGroupingMode: { row: "project-grouping" },
  sidebarProjectSortOrder: { row: "project-order" },
  sidebarThreadSortOrder: { title: "Chat order" },
  sidebarWorkingShelfEnabled: { row: "working-shelf" },
  sidebarProjectGroupingOverrides: { keep: "content", leaveOutOfFile: true },

  browserDefaultViewport: { row: "browser-default-viewport" },
  browserDefaultZoomFactor: { row: "browser-default-zoom" },
  browserDefaultAppearance: { row: "browser-default-appearance" },
  browserRecordingShowKeyPresses: { row: "browser-recording-key-presses" },
  browserRecordingShowMousePresses: { row: "browser-recording-key-presses" },
  browserLinkTarget: { row: "browser-link-target" },
  browserAutoShowFloatingPreview: { row: "browser-auto-show-floating-preview" },
  browserSearchEngine: { title: "Search engine" },
  browserCustomSearchUrl: { title: "Search engine" },
  pullRequestLinksOpenInApp: { title: "Open pull requests in Leonidas" },
  browserProfiles: { keep: "content", leaveOutOfFile: true },
  browserDefaultProfileId: { keep: "content", leaveOutOfFile: true },

  snapShotEnabled: { row: "snap-shot-enabled" },
  snapShotIncludeAccessibility: { row: "snap-shot-accessibility" },
  snapShotShortcut: { row: "snap-shot-shortcut" },
  snapShotShortcutAction: { row: "snap-shot-shortcut-action" },
  snapShotPlaySound: { row: "snap-shot-sound" },
  snapShotSound: { row: "snap-shot-sound" },
  snapShotFlash: { row: "snap-shot-flash" },
  snapShotAnimations: { row: "snap-shot-flash" },
  snipShortcutEnabled: { row: "snip-shortcut" },

  dictationToggleKey: { title: "Dictation shortcuts" },
  dictationHoldKey: { title: "Dictation shortcuts" },
  dictationMouseKey: { title: "Dictation shortcuts" },
  dictationMode: { title: "Dictation shortcuts" },

  loadBalancingEnabled: { row: "load-balancing", leaveOutOfFile: true },
  loadBalancingWeights: { keep: "content", leaveOutOfFile: true },
  favorites: { keep: "content", leaveOutOfFile: true },
  providerModelPreferences: { keep: "content", leaveOutOfFile: true },
  pullRequestMergeMethodOverrides: { keep: "content", leaveOutOfFile: true },

  onboardingCompletedAt: { keep: "record", leaveOutOfFile: true },
  defaultsRevision: { keep: "record", leaveOutOfFile: true },
  dismissedProviderUpdateNotificationKeys: { keep: "unused", leaveOutOfFile: true },
  composerToolbar: { keep: "unused" },
  composerToolbarCollapsed: { keep: "unused" },
  contextWindowMeterEnabled: { keep: "unused" },
  sidebarThreadPreviewCount: { keep: "unused" },
  usageControlIcon: { keep: "unused" },
  usageOverlayEnabled: { keep: "unused" },
};

const DEVICE_SETTING_KEYS = Object.keys(DEVICE_SETTINGS) as ReadonlyArray<DeviceSettingKey>;

const KEYS_BY_ROW = new Map<string, Array<DeviceSettingKey>>();
for (const key of DEVICE_SETTING_KEYS) {
  const definition = DEVICE_SETTINGS[key];
  if (!("row" in definition)) continue;
  const keys = KEYS_BY_ROW.get(definition.row);
  if (keys) keys.push(key);
  else KEYS_BY_ROW.set(definition.row, [key]);
}

/** Whether a settings row shows a device setting that differs from its default. */
export function isDeviceRowChanged(rowId: string | undefined, settings: ClientSettings): boolean {
  return deviceRowKeys(rowId).some((key) => isChanged(settings, key));
}

/** What a reset of one settings row writes: every device setting the row shows. */
export function deviceRowDefaults(rowId: string | undefined): ClientSettingsPatch {
  return defaultsOf(deviceRowKeys(rowId));
}

/** What "Restore device defaults" names in its dialog, and what it then writes. */
export function deviceDefaultsRestore(settings: ClientSettings): {
  readonly titles: ReadonlyArray<string>;
  readonly patch: ClientSettingsPatch;
} {
  const titles = new Set<string>();
  const changed: Array<DeviceSettingKey> = [];
  for (const key of DEVICE_SETTING_KEYS) {
    const definition = DEVICE_SETTINGS[key];
    if ("keep" in definition || !isChanged(settings, key)) continue;
    titles.add("row" in definition ? searchableSetting(definition.row).title : definition.title);
    changed.push(key);
  }
  return { titles: [...titles], patch: defaultsOf(changed) };
}

/** Whether an exported settings file carries this key. */
export function travelsInSettingsFile(key: string): boolean {
  return DEVICE_SETTINGS[key as DeviceSettingKey]?.leaveOutOfFile !== true;
}

function deviceRowKeys(rowId: string | undefined): ReadonlyArray<DeviceSettingKey> {
  return (rowId === undefined ? undefined : KEYS_BY_ROW.get(rowId)) ?? [];
}

function isChanged(settings: ClientSettings, key: DeviceSettingKey): boolean {
  return !Equal.equals(settings[key], DEFAULT_CLIENT_SETTINGS[key]);
}

function defaultsOf(keys: ReadonlyArray<DeviceSettingKey>): ClientSettingsPatch {
  return Object.fromEntries(keys.map((key) => [key, DEFAULT_CLIENT_SETTINGS[key]]));
}
