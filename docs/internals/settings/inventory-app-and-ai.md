# Settings inventory: app and AI tabs

> Phase 2 (2026-12-23) moved these rows into 12 tabs. The tab names below are the old ones. For the current place of a row, read the tab map in [README.md](./README.md).

Written 2026-12-21 by a research sub-agent. Read-only audit of 11 Settings tabs. No source file was changed.

Tabs covered: General, Appearance, Message box, Changes, Keyboard shortcuts, Screenshots, Chats, Browser, Devices, Tools, Scheduled tasks.

## How to read this file

Storage and scope tags used in every row:

- **Client (this device)**: key lives in `ClientSettingsSchema` (`packages/contracts/src/settings.ts:434`). It is saved in browser storage under `t3code:client-settings:v1` (`apps/web/src/clientPersistenceStorage.ts:5`). The desktop app also keeps a file copy (`apps/desktop/src/ipc/methods/clientSettings.ts`). The computer and project picker at the top of Settings does not change it.
- **Server (per computer)**: key lives in `ServerSettings` (`packages/contracts/src/settings.ts:1464`). Each connected computer keeps its own value. The scope picker chooses which computers get the write.
- **Server + project override**: the same, and the key is in `PROJECT_SCOPED_SERVER_SETTING_KEYS` (`packages/contracts/src/settings.ts:1280`), so one project can override it.
- **Local key**: a separate browser storage key, not in the two schemas.

"Unclear: yes" means a normal user cannot tell what happens from the label and helper text.

Rows are reached through `SettingsPagePanel` in `apps/web/src/components/settings/SettingsPanels.tsx` unless the row says otherwise. Row titles come from `apps/web/src/components/settings/settingsSearch.ts`.

---

## General

Route `/settings/general`. Everyday app behavior: menu bar, sidebar lists, confirmations, voice, privacy, notifications and free API keys. Panel body is `SettingsPanels.tsx:2671` to `3042`.

### Show menu bar

- Label and helper: "Show menu bar". "The File, Edit, View menus at the top. Press Alt to show or hide it."
- Control: switch.
- Default: on (hidden = false).
- Storage: Local key `leonidas:menu-bar-hidden` (`apps/web/src/components/menuBar/useMenuBarHidden.ts:7`). This device only. Not shown in the search index.
- Does: shows or hides the in-app menu bar. Proof: `apps/web/src/components/menuBar/MenuBarSettingsRow.tsx:7`.
- Verdict: KEEP. Cheap and useful on small screens.
- Unclear: no.

### Project grouping

- Label and helper: "Project grouping". "Put matching projects from different computers in one group."
- Control: switch. Off remembers the last "on" mode (repository or repository path).
- Default: on (`repository`, `settings.ts:101`).
- Storage: Client. Key `sidebarProjectGroupingMode`. Per-project overrides in `sidebarProjectGroupingOverrides`, which has no row here.
- Does: groups sidebar projects that share a repository. Proof: `packages/client-runtime/src/state/projectGrouping.ts:25`.
- Verdict: KEEP. Helper is fine. The "repository path" mode is unreachable from this switch.
- Unclear: no.

### Project order

- Label and helper: "Project order". "The order of projects in the sidebar project list and the command palette."
- Control: select: "Last message from you" (`updated_at`), "Date created", "Manual".
- Default: Last message from you (`settings.ts:89`).
- Storage: Client. Key `sidebarProjectSortOrder`.
- Does: sorts the sidebar and the command palette project list. Proof: `apps/web/src/components/CommandPalette.tsx:938`.
- Verdict: KEEP.
- Unclear: no.

### Working section (beta)

- Label and helper: "Working section (beta)". "Put chats that are working or being watched in a Working section. They go back to the top of the chat list when they need you."
- Control: switch.
- Default: on (`settings.ts` comment above `sidebarWorkingShelfEnabled`).
- Storage: Client. Key `sidebarWorkingShelfEnabled`.
- Does: folds running chats into a shelf in the sidebar. Proof: `apps/web/src/components/Sidebar.tsx:349`.
- Verdict: RENAME to "Working section". It ships on, so "(beta)" is noise.
- Unclear: no.

### Time format

- Label and helper: "Time format". "System default follows the clock setting of your browser or computer."
- Control: select: "System default", "12-hour", "24-hour".
- Default: System default.
- Storage: Client. Key `timestampFormat`.
- Does: formats times in chat and sidebar. Proof: `apps/web/src/timestampFormat.ts:13`.
- Verdict: KEEP.
- Unclear: no.

### Unpin confirmation

- Label and helper: "Unpin confirmation". "Ask before a chat leaves the pinned section."
- Control: switch.
- Default: off.
- Storage: Client. Key `confirmThreadUnpin`.
- Does: shows a confirm step before unpinning. Proof: `apps/web/src/hooks/useThreadActions.ts:767`.
- Verdict: MERGE with Archive confirmation and Delete confirmation into one group "Ask before..." (three switches in one row group or one multi-select).
- Unclear: no.
- Phase 1 (2026-12-21): Removed. No prompt. The existing undo toast stays. Key `confirmThreadUnpin` deleted.

### Agent activity

- Label and helper: "Agent activity". "Simple shows one live line while the agent works. Detailed lists every step."
- Control: select (Simple, Detailed).
- Default: Simple.
- Storage: Client. Key `agentActivity`. Replaced `showStepUpdates` on 2026-12-24.
- Does: in Simple, the running turn's tool calls and thoughts sit behind one live line. Proof: `apps/web/src/components/chat/MessagesTimeline.logic.ts`.
- Verdict: MOVE to Message box or Chats (it is about how replies look, not app behavior).
- Unclear: no.

### Show tool calls

- Label and helper: "Show tool calls". "Commands, file edits and searches. Questions and errors from the AI always show."
- Control: select (All, Only failed, None).
- Default: All.
- Storage: Client. Key `toolCallVisibility`. Added 2026-12-26, from upstream #30000 without its Zen level.
- Does: filters tool entries before the chat rows are built. Proof: `apps/web/src/components/chat/MessagesTimeline.logic.ts`.

### Open chats at my last message

- Label and helper: "Open chats at my last message". "You read each reply from its start. Off opens a chat at its end."
- Control: switch.
- Default: on.
- Storage: Client. Key `openThreadsAtLastUserMessage`. Added 2026-12-26, from upstream #54974 without its server change for turns over 500 rows.
- Does: uses the last user message as the opening position. Proof: `apps/web/src/components/chat/MessagesTimeline.tsx`.

### Archive confirmation

- Label and helper: "Archive confirmation". "Ask for a second click on the archive button before Leonidas archives a chat."
- Control: switch.
- Default: off.
- Storage: Client. Key `confirmThreadArchive`.
- Does: adds a second click to archive. Proof: `apps/web/src/hooks/useThreadActionMenu.ts:333`.
- Verdict: MERGE (see Unpin confirmation).
- Unclear: no.
- Phase 1 (2026-12-21): Removed. No prompt. The existing undo toast stays. Key `confirmThreadArchive` deleted.

### Retro before archive

- Label and helper: "Retro before archive". "Run a retro in a big chat before it archives, while its prompt cache is warm. Skip stops it."
- Control: switch.
- Default: off. Schema comment says beta, Claude chats over 200K tokens only.
- Storage: Server (per computer). Key `retroBeforeArchive`. The row writes it through the scope picker although it sits among client rows.
- Does: when archiving a big Claude chat the server first sends a retro turn. Proof: `apps/server/src/orchestration-v2/ArchiveRetro.ts:48`.
- Verdict: MOVE to Chats and RENAME "Write a retro before archiving big chats". It spends tokens, so keep off.
- Unclear: yes. "Retro", "prompt cache" and "Skip" are jargon. Skip is not on this row.

### Delete confirmation

- Label and helper: "Delete confirmation". "Ask before deleting a chat and its history."
- Control: switch.
- Default: on.
- Storage: Client. Key `confirmThreadDelete`.
- Does: confirm dialog before delete. Proof: `apps/web/src/components/Sidebar.tsx:2840`.
- Verdict: MERGE (see Unpin confirmation). Keep default on.
- Unclear: no.

### Quit shortcut

- Label and helper: "Quit shortcut" (aria "Quit shortcut behavior"). "Hold mode also quits when you press twice, fast."
- Control: select: "Direct", "Hold", "Double press".
- Default: Hold (`settings.ts:301`).
- Storage: Client. Key `confirmQuit`. Desktop app only (`isElectron`, `SettingsPanels.tsx:2953`).
- Does: decides how the quit key combo behaves. Proof: `apps/desktop/src/window/DesktopWindow.ts:642`.
- Verdict: RENAME "Quit key behavior" and rewrite helper: "Direct quits at once. Hold needs the keys held for a moment. Double press needs two quick presses."
- Unclear: yes. The helper explains only one of three options and never says which key.

### Start with computer

- Label and helper: "Start with computer". "Open Leonidas when you sign in to your computer."
- Control: switch.
- Default: reads the OS state, not a stored setting.
- Storage: desktop bridge (`window.desktopBridge.loginItem`). Hidden on the web and in unpackaged desktop runs.
- Does: sets the OS login item. Proof: `apps/web/src/components/settings/LoginItemSettings.tsx:34`.
- Verdict: KEEP.
- Unclear: no.

### Voice dictation

- Label and helper: "Voice dictation". On: "On. Press the mic button in the composer to dictate." Off: "Off. Connect a free Groq key to dictate prompts."
- Control: buttons "Set up voice" or "Change key", and "Remove key". Opens a dialog "Set up voice".
- Default: off until a key is saved.
- Storage: Server (per computer), secret `groqApiKey`, kept in the secret store. Row shows only for the primary computer.
- Does: stores or clears the Groq key that Scribe uses. Proof: `apps/web/src/components/settings/VoiceSettingsRow.tsx:27`.
- Verdict: MERGE with the Groq row under "API keys" (same key, two places).
- Unclear: yes. The "composer" word is not the label users see ("Message box").

### Start and stop shortcut

- Label and helper: "Start and stop shortcut". "Press once to start dictating, press again to stop."
- Control: key recorder button.
- Default: blank means the platform default: `Ctrl+Win+Space` on Windows, `Fn+Space` on macOS (`packages/shared/src/dictationTrigger.ts:64`).
- Storage: Client. Key `dictationToggleKey`. UI shows on Windows desktop only (`DictationTriggerSettings.tsx:141`).
- Does: global hotkey that starts dictation. Proof: `apps/desktop/src/dictationHotkey/DictationHotkey.ts:105`.
- Verdict: KEEP. Show on macOS too, the hook already has Mac defaults.
- Unclear: no.

### Hold-to-talk shortcut

- Label and helper: "Hold-to-talk shortcut". "Dictate while you hold these keys. Pressing any other key cancels."
- Control: key recorder.
- Default: `Ctrl+Win` (Windows), `Fn` (macOS). Same storage, key `dictationHoldKey`.
- Does: hold to dictate. Proof: `DictationHotkey.ts:105`.
- Verdict: KEEP.
- Unclear: no.

### Mouse button

- Label and helper: "Mouse button". "A side button or the wheel. It does not also go Back in other apps."
- Control: mouse recorder.
- Default: `Mouse4`. Key `dictationMouseKey`. Windows desktop only.
- Does: global mouse trigger. Proof: `DictationHotkey.ts:105`.
- Verdict: KEEP.
- Unclear: no.

### Mouse button mode

- Label and helper: "Mouse button mode". "Toggle: click to start, click to stop. Hold: dictate while the button is down."
- Control: two buttons, Toggle and Hold.
- Default: Toggle. Key `dictationMode`.
- Does: how the mouse trigger behaves. Proof: `DictationHotkey.ts:109`.
- Verdict: KEEP.
- Unclear: no.

### Reset dictation shortcuts

- Label and helper: "Reset dictation shortcuts". "Go back to Ctrl+Win+Space, Ctrl+Win and Mouse4."
- Control: button. This is an action, not a setting.
- Verdict: KEEP as an action.
- Unclear: no.

### Share anonymous usage

- Label and helper: "Share anonymous usage". "Counts and timings only, tied to a random ID. Never your messages, code, file names or paths."
- Control: switch.
- Default: unknown until the consent prompt is answered (`usageAnalyticsStore.ts:116`). In dev builds it starts as declined.
- Storage: Local key `leonidas:usage-analytics:v1` (`apps/web/src/lib/usageAnalytics/usageAnalyticsStore.ts:196`). This device only.
- Does: consent flag for usage events. Proof: `usageAnalyticsStore.ts:116`.
- Verdict: KEEP.
- Unclear: no.

### Share crash and speed data

- Label and helper: "Share crash and speed data". "Crash reports, error types and timings with rough groups for build, system and screen. Separate from usage. Never your messages, code or paths."
- Control: switch.
- Default: unknown (same store, `performanceConsent`).
- Does: consent for crash and timing reports. Proof: `usageAnalyticsStore.ts:117`.
- Verdict: MERGE with "Share anonymous usage" into one "Help improve Leonidas" choice with a detail toggle.
- Unclear: no.

### Your install ID and privacy notice

- Label and helper: "Your install ID and privacy notice". "Random ID: {id}. Use Delete my data below to start fresh."
- Control: buttons "Copy ID" and "Read the privacy notice". Status and actions, not a setting. Followed by a usage data viewer (`UsageDataViewer`).
- Unclear: yes. "Delete my data below" points at a control that is inside the data viewer, not labelled here.

### Tester name (optional)

- Label and helper: "Tester name (optional)". "Only for testers helping us: adds this name to your usage so we can tell testers apart."
- Control: text. Shown only after consent is granted (`UsageAnalyticsSettings.tsx:66`).
- Default: empty. Local key `leonidas:usage-analytics:v1`, field `friendLabel`.
- Verdict: REMOVE from the normal UI, or hide behind a tester flag. Normal users are not testers.
- Unclear: yes.
- Phase 1 (2026-12-21): shown only in dev builds (`import.meta.env.DEV`).

### Friends leaderboard

- Label and helper: "Friends leaderboard". "Compare this week with friends you invite. We share only counts: words dictated, messages sent and active days. We use a random ID made for this, and never your messages."
- Control: switch. When on, shows the three rows below.
- Default: unknown (`leaderboardConsent`, `usageAnalyticsStore.ts:123`).
- Storage: Local key `leonidas:usage-analytics:v1`.
- Does: consent for sending weekly counts to a leaderboard. Proof: `apps/web/src/components/settings/LeaderboardSettings.tsx:52`.
- Verdict: KEEP, but MOVE to a Social or Privacy block if the leaderboard stays.
- Unclear: no.

### Show my nickname

- Label and helper: "Show my nickname". "Off keeps you anonymous: friends see Friend 1, Friend 2 and so on."
- Control: text field plus switch. Default: off, empty name (`boardNickname: ""`, `boardPublic: false`).
- Storage: Local key `leonidas:usage-analytics:v1`.
- Verdict: KEEP.
- Unclear: no.

### Invite code

- Label: "Invite code". Helper text is built from state (`LeaderboardSettings.tsx:87`).
- Control: buttons "Make a board" style action, text field (8 characters), "Join". Actions. Not a setting.

### Board {code}

- Status list of boards you joined, with a leave button. Status display and action. Not a setting.

### Chat notifications

- Label and helper: "Chat notifications". "System alerts when a chat finishes, fails, or needs permission. Applies to this device while Leonidas is open." (replaced by a permission message when a request fails).
- Control: select: "Off", "Notifications only", "Sound only", "Notifications with sound".
- Default: Off (`settings.ts:435`).
- Storage: Client. Key `notificationMode`. The same control also appears in the inbox window (`apps/web/src/components/windows/inbox/NotificationRules.tsx:94`).
- Does: decides if system alerts and sounds fire. Proof: `apps/web/src/threadNotifications.ts:7`.
- Verdict: DEFAULT-CHANGE to "Notifications with sound" on the desktop app. Agents run for minutes, and the permission prompt already appears when the user picks a mode. Also remove the duplicate control in the inbox window or share one component.
- Unclear: no.
- Phase 1 (2026-12-21): default is now "notifications-and-sound". Desktop cards still need OS permission.

### Quiet hours

- Label and helper: "Quiet hours". "Silence sounds and system alerts between these times. In-app toasts still appear."
- Control: switch with two time inputs.
- Default: off, 22:00 to 07:00.
- Storage: Client. Keys `notificationQuietHoursEnabled`, `notificationQuietHoursStart`, `notificationQuietHoursEnd`.
- Does: suppresses alerts inside the window. Proof: `apps/web/src/threadNotifications.ts:51`.
- Verdict: KEEP.
- Unclear: no.

### Notification volume

- Label and helper: "Notification volume". "How loud notification sounds play on this device."
- Control: slider 0 to 100, step 5.
- Default: 100.
- Storage: Client. Key `notificationVolume`. Duplicate at `NotificationRules.tsx:98`.
- Does: not confirmed which file applies the volume to the audio. Only the two UIs read it in the files checked.
- Verdict: MERGE into Chat notifications (show only when a sound mode is picked).
- Unclear: no.

### In-app notifications

- Label and helper: "In-app notifications". "Show a small notice when another chat finishes, fails, or needs permission while this app is in front."
- Control: switch.
- Default: off (`settings.ts:436`).
- Storage: Client. Key `inAppNotificationsEnabled`. Duplicate at `NotificationRules.tsx:93`.
- Verdict: DEFAULT-ON. A toast inside the app that is already open is harmless and helps with parallel chats.
- Unclear: no.
- Phase 1 (2026-12-21): default is now on.

### Groq key (API keys section)

- Label and helper: "Groq key" plus purpose text, numbered steps and "Open page" link (from `packages/shared/src/apiKeyProviders.ts:25`).
- Control: password text field with Save, Remove and a test action. Write-only, a saved key is never shown.
- Default: none.
- Storage: Server (per computer), secret `groqApiKey`. Primary computer only.
- Does: key for dictation (Scribe) and for the Auto-pick engine "Groq". Proof: `apps/web/src/components/settings/ApiKeysSettings.tsx:22`.
- Verdict: MERGE with Voice dictation row.
- Unclear: no.

### Artificial Analysis key (API keys section)

- Label and helper: "Artificial Analysis key" plus steps, link and "Set up with a guide" (`packages/shared/src/apiKeyProviders.ts:44`).
- Control: password text field with Save, Remove, test.
- Default: none. Storage: Server (per computer), secret `artificialAnalysisApiKey`.
- Does: unlocks per-effort model benchmarks. Proof: `ApiKeysSettings.tsx:22`.
- Verdict: MOVE to the Models tab, where benchmarks are shown.
- Unclear: yes. The name does not say what it is for until the helper is read.

### Reset notification (section button)

- Action. Resets the six notification keys (`SettingsPanels.tsx:2987`). Not a setting.

---

## Appearance

Route `/settings/appearance`. How the app looks: color mode, themes, wallpaper, contrast, fonts, motion. Panel body is `AppearanceSettingsPanel`, `SettingsPanels.tsx:1405` to `2270`.

### Color scheme

- Label: "Color scheme". No helper. Control: three tiles, System, Light, Dark (`ThemeSettings.tsx:679`).
- Default: System.
- Storage: browser theme storage via `useTheme` (storage key not looked up). Client side only.
- Does: sets light or dark. Proof: `apps/web/src/components/settings/ThemeSettings.tsx:839`.
- Verdict: KEEP.
- Unclear: no.

### Themes

- Label: "Themes". No helper. Control: theme library grid with per-theme Duplicate, Edit, Export, plus Import and a theme editor (`ThemeSettings.tsx:844`).
- Default: Leonidas theme.
- Storage: browser theme storage, custom themes stored client side. Server key `defaultTheme` (environment theme) has no row here.
- Verdict: KEEP.
- Unclear: no.

### Wallpaper: Image

- Label and helper: "Image". "Shows behind chats, Home and every page on this device. Text stays readable on any image."
- Control: tile picker: None, Match theme, built-in images, Your image, Upload.
- Default: None (`apps/web/src/wallpaper/wallpaper.logic.ts:21`).
- Storage: Local key `leonidas-code:appearance-wallpaper:v1`. Uploaded image in a local store.
- Verdict: KEEP.
- Unclear: no.

### Wallpaper: Blur, Brightness, Image contrast

- Labels: "Blur" (0 to 40 px, default 0), "Brightness" (30 to 130 percent, default 100), "Image contrast" (50 to 150 percent, default 100) (`wallpaper.logic.ts:10`).
- Control: three sliders. A "Reset sliders" button appears when changed.
- Storage: Local key `leonidas-code:appearance-wallpaper:v1`.
- Verdict: MERGE into one "Adjust image" disclosure. Three sliders are many for a rarely used feature.
- Unclear: no.

### Your name

- Label and helper: "Your name". "Shown in the new chat greeting, for example Good morning, Jake."
- Control: text.
- Default: empty. Storage: Client. Key `greetingName`.
- Does: greeting on the empty chat screen. Proof: `apps/web/src/components/chat/DraftHeroHeadline.tsx:105`.
- Verdict: MOVE to General.
- Unclear: no.

### Interface contrast

- Label and helper: "Interface contrast". "Adjust the contrast of colors and borders across the interface."
- Control: slider 50 to 200.
- Default: 100. Storage: Client. Key `appearanceContrast`.
- Does: Proof: `apps/web/src/routes/__root.tsx:384`.
- Verdict: KEEP (accessibility).
- Unclear: no.

### Glass opacity

- Label and helper: "Glass opacity". "Higher values make menus, dialogs, and the message box more solid."
- Control: slider 40 to 100.
- Default: 80. Storage: Client. Key `glassOpacity`.
- Does: Proof: `__root.tsx:414`.
- Verdict: MERGE with Interface contrast under "Contrast and transparency".
- Unclear: no.

### Leonidas grid

- Label and helper: "Leonidas grid" (aria "Show Leonidas grid"). "Show the grid behind the work area in the Leonidas theme."
- Control: switch. Disabled outside the Leonidas theme.
- Default: off (`apps/web/src/leonidasAtmosphere.ts:17`).
- Storage: Local key `leonidas-code:appearance-grid`.
- Does: sets a data attribute that draws the grid. Proof: `leonidasAtmosphere.ts:30`.
- Verdict: MERGE with Crimson glow into "Leonidas theme extras".
- Unclear: no.

### Crimson glow

- Label and helper: "Crimson glow". "Change the red glow in the Leonidas theme."
- Control: slider 0 to 100, step 5. Disabled outside the Leonidas theme.
- Default: 0, which is off (`leonidasAtmosphere.ts:9`, "Jake rejected glow on the canvas").
- Storage: Local key `leonidas-code:appearance-glow`.
- Does: Proof: `leonidasAtmosphere.ts:31`.
- Verdict: MERGE (see Leonidas grid).
- Unclear: yes. Helper reads as if a red glow exists today, but the shipped value is zero.

### Reset to Leonidas

- Label and helper: "Reset to Leonidas". "Return to the Leonidas theme with the grid on and the crimson glow at its default. Light or dark mode stays as it is."
- Control: button. Action, not a setting. It turns the grid on (`SettingsPanels.tsx:1649`), but the shipped grid default is off, so the button text and the default disagree.
- Unclear: yes.

### Build label

- Label and helper: "Build label". "Choose how Leonidas shows that this is a Dev or Nightly build."
- Control: select: "Artwork", "Version label", "None". Shown only on Dev or Nightly builds (`SettingsPanels.tsx:1660`).
- Default: Artwork (`settings.ts:224`).
- Storage: Client. Key `environmentIdentificationMode`.
- Does: Proof: `apps/web/src/hooks/useSettings.ts:234`.
- Verdict: REMOVE from user settings. A developer-only choice. Hardcode artwork.
- Unclear: no.
- Phase 1 (2026-12-21): kept. It already shows only in Dev and Nightly builds.

### Colors for changes

- Label and helper: "Colors for changes". "Choose colors for added and removed lines, including the counts."
- Control: select: "Red & green (default)", "Blue & orange".
- Default: red-green. Storage: Client. Key `diffColorScheme`.
- Does: Proof: `__root.tsx:388`.
- Verdict: MOVE to Changes.
- Unclear: no.

### Message box context

- Label and helper: "Message box context". "Keep the branch and separate copy controls below the message box after a chat starts."
- Control: switch.
- Default: off. Storage: Client. Key `persistComposerContextStrip`.
- Does: Proof: `apps/web/src/components/ChatView.tsx:3810`.
- Verdict: MOVE to Message box, and DEFAULT-ON if testing shows no clutter, so the active branch stays visible.
- Unclear: yes. "separate copy" is the app's word for a worktree and is not explained here.
- Phase 1 (2026-12-21): Removed. Always on. Key `persistComposerContextStrip` deleted.

### Chat width

- Label and helper: "Chat width". "Set how wide messages and the message box can be on large screens."
- Control: select: "Comfortable (default)", "Wide", "Full".
- Default: comfortable. Storage: Client. Key `chatWidth`.
- Does: Proof: `__root.tsx:393`.
- Verdict: KEEP.
- Unclear: no.

### Same side panel width in every chat

- Label and helper: "Same side panel width in every chat". No helper.
- Control: switch. Default: on. Storage: Client. Key `sharedPanelWidth`. Added 2026-12-26, from upstream #53406.
- Does: one saved width for all chats, and one for Project chats. Off returns the saved width of each chat. Proof: `apps/web/src/components/ChatView.tsx`.

### Render math

- Label and helper: "Render math". "Typeset LaTeX math, such as $x^2$ or \[x^2\], in messages and Markdown previews. The composer keeps TeX source editable."
- Control: switch.
- Default: off. The schema says off keeps KaTeX out of the render path (`settings.ts:688`).
- Storage: Client. Key `mathRenderingEnabled`.
- Does: Proof: `apps/web/src/components/ChatMarkdown.tsx:2439`.
- Verdict: DEFAULT-ON if KaTeX is loaded lazily. Models write math often, and raw TeX looks broken.
- Unclear: yes. "TeX" and "composer" are jargon.
- Phase 1 (2026-12-21): Removed. Always on. Key `mathRenderingEnabled` deleted.

### Word help

- Label and helper: "Word help". "Underlines hard words in AI replies. Hover or tap one to see what it means. New marks the most words. If you ask AI about a word and this computer has no local model, the reply text goes to your free online AI."
- Control: select: "Off", "New", "Learning", "Pro".
- Default: Learning.
- Storage: Client. Key `wordHelpLevel`.
- Does: Proof: `ChatMarkdown.tsx:3507`.
- Verdict: RENAME options to "Off", "Most words", "Some words", "Few words". Keep default.
- Unclear: yes. "New, Learning, Pro" describe the reader, and the helper only explains New.

### Tabs: Marketing, Content, Team (three switches)

- Labels and helper: "Marketing", "Content", "Team". Helper on each: "Show in this workspace". Section title "Tabs".
- Control: three switches. Shown only when the active workspace is not business or trading (`ShowTabsSection.tsx:17`).
- Default: off per workspace.
- Storage: per workspace via `useRailShowAnyway` (a client store, key not looked up).
- Does: brings a business tab back in other workspaces. Proof: `apps/web/src/components/settings/ShowTabsSection.tsx:8`.
- Note: the code pairs id `content` with title "Marketing" and id `deals` with title "Content" (`ShowTabsSection.tsx:8-9`). Possible label mix-up.
- Verdict: MOVE to a Workspaces tab or the rail itself.
- Unclear: yes.

### Calm motion

- Label and helper: "Calm motion". "Turn off all animation."
- Control: switch.
- Default: off. Storage: Client. Key `calmMotion`.
- Does: Proof: `__root.tsx:398`.
- Verdict: MERGE with Panel animations. Calm motion should be a "0 / Off" end of one control.
- Unclear: no.

### Panel animations

- Label and helper: "Panel animations". "Set how fast panels open and close."
- Control: slider 0 to 400 ms.
- Default: 0 ms (`settings.ts:188`, chosen because width transitions cost layout work).
- Storage: Client. Key `panelAnimationDurationMs`.
- Does: Proof: `apps/web/src/panelAnimations.ts:34`.
- Verdict: MERGE (see Calm motion). Show a ms value.
- Unclear: yes. Default of 0 means panels snap, but nothing says so.

### Typography: Advanced switch

- Label: "Advanced" in the Typography header (aria "Show advanced typography settings").
- Control: switch. Not a setting of the app, only a view toggle.
- Default: off. Local key `TYPOGRAPHY_ADVANCED_STORAGE_KEY` (`SettingsPanels.tsx:2233`).
- Verdict: KEEP as a view toggle.

### Interface font

- Label and helper: "Interface font". "Everything outside code blocks and the terminal."
- Control: font picker plus size stepper ("Interface font size"). In simple mode this row also shows previews.
- Default: system font, size 16 (`settings.ts:196`).
- Storage: Client. Keys `fontFamilySans`, `fontSizeInterface`.
- Does: Proof: `__root.tsx:426`.
- Verdict: KEEP.
- Unclear: no.

### Monospace font (simple mode)

- Label and helper: "Monospace font". "Code blocks, changes, file previews, and the terminal."
- Control: font picker plus code size.
- Default: system mono, size 13. Keys `fontFamilyCode`, `fontSizeCode`. Reader: `__root.tsx:427`.
- Verdict: KEEP.
- Unclear: no.

### Message font (advanced only)

- Label and helper: "Message font". "Only the box where you write messages. A mono font works well here."
- Control: font picker plus size ("Message font size").
- Default: size 14. Keys `fontFamilyComposer`, `fontSizePrompt`. Reader: `__root.tsx:428`.
- Verdict: KEEP, advanced only.
- Unclear: no.

### Code font (advanced only)

- Label: "Code font". Helper depends on mode (`SettingsPanels.tsx:2045`).
- Control: font picker plus size. Default size 13. Keys `fontFamilyCode`, `fontSizeCode`.
- Verdict: MERGE with Monospace font. Same keys, two labels.
- Unclear: no.

### Terminal font (advanced only)

- Label and helper: "Terminal font". "Terminal output. Code blocks and changes have their own size."
- Control: font picker plus size. Default size 12, range 8 to 20 (`settings.ts:214-220`). Keys `fontFamilyTerminal`, `fontSizeTerminal`.
- Does: Proof: `apps/web/src/components/TerminalViewport.tsx:432`.
- Verdict: KEEP, advanced only.
- Unclear: no.

### Font smoothing (macOS, advanced only)

- Label and helper: "Font smoothing". "Use thinner gray text smoothing instead of the macOS default."
- Control: switch. Shown only on macOS (`SettingsPanels.tsx:2113`).
- Default: on. Storage: Client. Key `fontSmoothing`. Reader: `__root.tsx:432`.
- Verdict: KEEP.
- Unclear: yes. The helper says gray smoothing replaces the default, but the default value is "on".

### Word wrap

- Label and helper: "Word wrap". "Wrap long lines in code blocks, tables, changes, and file previews by default."
- Control: switch.
- Default: on. Storage: Client. Key `wordWrap`.
- Does: Proof: `ChatMarkdown.tsx:576`, and the Changes panel starts from it (`DiffPanel.tsx:205`).
- Verdict: MOVE to Changes, or keep here and rename "Wrap long lines in code". It also has a toolbar toggle in the Changes panel.
- Unclear: no.

---

## Message box

Route `/settings/chat`. The place where you write: sending, skills, prediction, formatting. Panel body is `SettingsPanels.tsx:3043` to `3392`.

### Send shortcut

- Label and helper: "Send shortcut". "Choose when Enter sends a message or adds a new line"
- Control: select: "Enter", "Ctrl + Enter for multiline messages" (Cmd on Mac), "Ctrl + Enter always".
- Default: Enter. Storage: Client. Key `sendShortcut`.
- Does: Proof: `apps/web/src/composer-logic.ts:34`.
- Verdict: KEEP. Add a final period to the helper.
- Unclear: yes. "Ctrl + Enter for multiline messages" does not say what a single-line message does.

### Sending a message during a reply

- Label and helper: "Sending a message during a reply" (aria "Follow-up behavior"). "Choose what happens when you send a message while the AI works. A message can wait, or it can go to the AI right now. " plus the key to do the opposite for one message.
- Control: select: "Queue", "Steer".
- Default: Queue. Storage: Client. Key `followUpBehavior`.
- Does: Proof: `apps/web/src/components/chat/ChatComposer.tsx:1888`.
- Verdict: RENAME options to "Wait until the reply ends" and "Send right now". Keep default.
- Unclear: yes. "Queue" and "Steer" are jargon.
- Phase 1 (2026-12-21): new default is Steer (was Queue).

### Show skills in slash menu

- Label and helper: "Show skills in slash menu". "Also show skills in the / menu. Skills always show when you type $."
- Control: switch.
- Default: on. Storage: Client. Key `showSkillsInSlashMenu`.
- Does: Proof: `packages/client-runtime/src/providerSkills.ts:43`.
- Verdict: REMOVE, hardcode on. Skills still show with `$`, and off hides features from users.
- Unclear: no.
- Phase 1 (2026-12-21): Removed. Always on. Key `showSkillsInSlashMenu` deleted.

### Skill limit for Auto-pick

- Label and helper: "Skill limit for Auto-pick". "The Auto-pick skills button above the message box keeps your message to this many skills in total. It may add fewer, or none."
- Control: select 1 to 5.
- Default: 3. Storage: Client. Key `composerSuggestSkillCap`.
- Does: Proof: `ChatComposer.tsx:5684`.
- Verdict: MERGE into the Auto-pick group (one block: engine, limit, model ids).
- Unclear: no.
- Phase 1 (2026-12-21): Removed. Fixed at 3. Key `composerSuggestSkillCap` deleted.

### Auto-pick model

- Label and helper: "Auto-pick model". "Which model chooses skills for Auto-pick. Automatic tries a free OpenRouter model, then the Groq key Scribe uses, then a local model if you name one. It never uses your chat plan. Keywords only calls no model."
- Control: select: "Automatic (chat model, then keywords)", "OpenRouter", "Groq", "Local model", "My chat model only (uses my plan)", "Keywords only".
- Default: Automatic. Storage: Client. Key `composerAutoPickEngine`.
- Does: Proof: `ChatComposer.tsx:5685`.
- Unclear: yes. The helper says Automatic tries free OpenRouter and Groq, and "never uses your chat plan". The option label says "chat model, then keywords". The server comment says "auto" never calls a free engine (`apps/server/src/workspace/SkillPick.ts:113`). The helper looks stale. Which model runs in Automatic was not traced to the end.
- Verdict: RENAME and fix helper. Consider REMOVE of the free engines, since the code says they fail the speed gate.
- Phase 1 (2026-12-21): Removed. Fixed at Automatic. Key `composerAutoPickEngine` deleted.

### Auto-pick model ids

- Label and helper: "Auto-pick model ids". "The model id each engine runs. Free OpenRouter models allow about 50 requests a day. Groq uses the key you saved for Scribe, and its Qwen model may bill your Groq account. Leave an id empty to skip that engine."
- Control: three text fields (OpenRouter, Groq, Local). Hidden when the engine is "Keywords only" or "My chat model only".
- Defaults: `openrouter/free`, `qwen/qwen3.8-27b`, empty (`settings.ts:620-630`).
- Storage: Client. Keys `composerAutoPickOpenRouterModel`, `composerAutoPickGroqModel`, `composerAutoPickLocalModel`.
- Does: Proof: `ChatComposer.tsx:5686`.
- Verdict: REMOVE from the UI (move to Advanced). Normal users should not type model ids.
- Unclear: yes.
- Phase 1 (2026-12-21): Removed. Fixed at the shipped ids. Keys `composerAutoPickOpenRouterModel`, `composerAutoPickGroqModel`, `composerAutoPickLocalModel` deleted.

### Skill folders

- Label and helper: "Skill folders". "Put skills in your own folders. The / menu shows each folder as one row. Skills with a category or a source also group themselves."
- Control: list editor (`SkillFoldersEditor`).
- Default: no folders. Storage: Client. Key `skillFolders`, mirrored to the server (`useSkillFoldersMirror`).
- Does: groups skills in the slash menu. Proof: `ChatComposer.tsx:1746`.
- Verdict: KEEP.
- Unclear: no.

### Message prediction

- Label and helper: "Message prediction". "Finish your draft with help from this chat and your past messages. Tab accepts it. Escape hides it."
- Control: switch.
- Default: on. Storage: Client. Key `composerPromptPredictionEnabled`.
- Does: turns ghost-text suggestions on. Proof: `ChatComposer.tsx:1420`.
- Verdict: MERGE with Prediction source into one select: Off, History only, Local model, Online model.
- Unclear: no.

### Prediction source

- Label and helper: "Prediction source". "History only does not call a model. Local model runs on this computer. Online model uses the usage limit or the API bill of the chosen AI account."
- Control: select: "History only", "Local model (Ollama)", "Cloud model".
- Default: History only (`local`). Storage: Server (per computer). Key `promptPredictionMode`.
- Does: Proof: `apps/server/src/workspace/PromptSuggestion.ts:78`.
- Verdict: RENAME option "Cloud model" to "Online model" (helper and search title say "Online").
- Unclear: yes (naming mismatch).
- Phase 1 (2026-12-21): row removed. Key kept, because the server still reads it (shipped default `local`).

### Local prediction model

- Label and helper: "Local prediction model". "Enter the name of a model that is installed in Ollama on this computer. If the model is not available, Leonidas uses history only."
- Control: text. Shown only for "Local model".
- Default: empty. Storage: Server (per computer). Key `promptPredictionLocalModel`.
- Does: Proof: `PromptSuggestion.ts:83`.
- Verdict: KEEP.
- Unclear: no.
- Phase 1 (2026-12-21): row removed. Key kept, because chat title generation also reads it.

### Online prediction model

- Label and helper: "Online prediction model". With a model set: "A model only for message suggestions. Its AI account pays for each suggestion, also the ones you do not use." Without: "Now uses the model for writing text. Choose a smaller model to use less."
- Control: model picker. Shown only for "Cloud model".
- Default: none, falls back to the text-writing model. Storage: Server (per computer). Key `promptPredictionModelSelection`.
- Does: Proof: `PromptSuggestion.ts:80`.
- Verdict: KEEP.
- Unclear: no.
- Phase 1 (2026-12-21): row removed. Key kept, because the server still reads it.

### Online prediction limit

- Label and helper: "Online prediction limit". "Most online predictions per hour for all connected devices. Zero turns online predictions off. The count starts again when Leonidas restarts."
- Control: number field.
- Default: 30. Storage: Server (per computer). Key `promptPredictionCloudRequestLimit`.
- Does: Proof: `PromptSuggestion.ts:107`.
- Verdict: KEEP.
- Unclear: no.
- Phase 1 (2026-12-21): row removed. Key kept, because the server still reads it (shipped default 30).

### Rich text message box

- Label and helper: "Rich text message box". "Show formatted Markdown as you type."
- Control: switch.
- Default: on. Storage: Client. Key `composerRichTextEnabled`.
- Does: Proof: `ChatComposer.tsx:6602`.
- Verdict: KEEP.
- Unclear: no.

### Shrink the message box when you scroll

- Label and helper: "Shrink the message box when you scroll". "Shrink the message box of an existing chat to one line when you scroll the chat. Click the message box or start to type to make it big again."
- Control: switch.
- Default: on. Storage: Client. Key `composerCollapseOnScroll`.
- Does: Proof: `ChatComposer.tsx:4327`.
- Verdict: KEEP.
- Unclear: no.

---

## Changes

Route `/settings/diffs`. How the file changes panel opens and looks. Panel body is `SettingsPanels.tsx:3393` to `3544`.

### Hide space-only changes

- Label and helper: "Hide space-only changes" (aria "Hide space-only changes by default"). "Choose if the changes panel hides edits that only change spaces."
- Control: switch.
- Default: on. Storage: Client. Key `diffIgnoreWhitespace`.
- Does: starting value for the panel's whitespace toggle. Proof: `apps/web/src/components/DiffPanel.tsx:206`.
- Verdict: KEEP. Rename "Hide whitespace-only changes" is clearer.
- Unclear: no.

### Default state of changed files

- Label and helper: "Default state of changed files". "Open changed files expanded or collapsed when you open changes or the Code tab of a pull request."
- Control: select: "Expanded", "Collapsed".
- Default: Collapsed. Storage: Client. Key `diffFilesCollapsed`.
- Does: Proof: `DiffPanel.tsx:518`.
- Verdict: KEEP.
- Unclear: no.

### Layout of changes

- Label and helper: "Layout of changes". "Show changes stacked or side by side. The switch in the changes toolbar also changes this."
- Control: select: "Stacked", "Split".
- Default: Stacked. Storage: Client. Key `diffLayout`.
- Does: Proof: `DiffPanel.tsx:203`.
- Verdict: REMOVE as a settings row. The toolbar toggle already sets it.
- Unclear: no.
- Phase 1 (2026-12-21): Removed. The toolbar toggle sets it. The key `diffLayout` stays because the toolbar writes it.

### Proactive panels

- Label and helper: "Proactive panels". "Open linked pull requests first. If there is none, open Changes when the AI edits at least 3 files or 50 lines."
- Control: switch.
- Default: off. Storage: Client. Key `proactivePanelsEnabled`.
- Does: auto-opens a right panel after edits. Proof: `apps/web/src/components/ChatView.tsx:5364`.
- Verdict: DEFAULT-ON. It is a quality-of-life feature that shows what the AI did.
- Unclear: no. (Thresholds 3 files and 50 lines are hardcoded.)

---

- Phase 1 (2026-12-21): new default is on (was off).

## Keyboard shortcuts

Route `/settings/keybindings`. A searchable list of every shortcut with a key recorder and an optional "when" condition. Component `KeybindingsSettingsPanel` (`apps/web/src/components/settings/KeybindingsSettings.tsx`).

### Shortcut list

- Label: one row per command, titled by `commandLabel` (`KeybindingsSettings.logic.ts:373`). No helper text.
- Control: key recorder button, a condition editor (when clause) and a row menu with "Reset" for custom rows and remove.
- Default: see the table.
- Storage: Server (per computer). Keybindings file read by `apps/server/src/keybindings.ts`. Defaults are in `packages/shared/src/keybindings.ts:147`. A late default (`mod+enter` for `composer.sendBackground`) is added by the server (`keybindings.ts:98`).
- Does: binds keys to app commands. Proof: `packages/shared/src/keybindings.ts:147`.
- Verdict: KEEP.
- Unclear: yes for "when" conditions such as `previewFocus` and `draftThreadRoute`. A user cannot guess them.

### Search keyboard shortcuts

- Label: placeholder "Search keyboard shortcuts". Control: text filter. Not a setting.

`mod` means Cmd on macOS and Ctrl elsewhere. Several commands only act in a context (for example `terminalFocus` or `previewFocus`), and the same key can appear twice.

| Command                                   | Default key                   |
| ----------------------------------------- | ----------------------------- |
| sidebar.toggle                            | mod+b                         |
| navigation.back                           | mod+[                         |
| navigation.forward                        | mod+]                         |
| terminal.toggle                           | mod+j                         |
| rightPanel.toggle                         | mod+alt+b                     |
| threadPanel.toggle                        | mod+shift+b                   |
| rightPanel.new                            | mod+t                         |
| terminal.split                            | mod+d                         |
| terminal.splitVertical                    | mod+shift+d                   |
| terminal.new                              | mod+n                         |
| terminal.close                            | mod+w                         |
| rightPanel.close                          | mod+w                         |
| view.reopenClosed                         | mod+shift+t                   |
| diff.toggle                               | mod+d                         |
| preview.toggle                            | mod+shift+j                   |
| preview.refresh                           | mod+r                         |
| preview.focusUrl                          | mod+l                         |
| preview.zoomIn                            | mod+= and mod++               |
| preview.zoomOut                           | mod+-                         |
| preview.resetZoom                         | mod+0                         |
| commandPalette.toggle                     | mod+k                         |
| capture.open                              | mod+shift+i                   |
| feedback.open                             | mod+alt+f                     |
| filePicker.toggle                         | mod+p                         |
| projectSearch.toggle                      | mod+shift+f                   |
| usage.open                                | mod+u                         |
| settings.open                             | mod+,                         |
| tasks.open                                | mod+alt+t                     |
| notifications.open                        | mod+alt+i                     |
| chatPanes.toggle                          | mod+alt+l                     |
| layout.swap                               | ctrl+shift+.                  |
| theme.select                              | mod+alt+a                     |
| appearance.cycle                          | mod+alt+shift+a               |
| themeEditor.toggle                        | mod+alt+shift+t               |
| composer.stash                            | mod+s                         |
| composer.attach                           | mod+shift+u                   |
| approval.accept                           | mod+shift+y                   |
| thread.stop                               | mod+.                         |
| thread.steerQueuedMessage                 | mod+shift+enter               |
| thread.editQueuedMessage                  | alt+arrowup                   |
| composer.sendAlternate                    | mod+enter                     |
| composer.sendBackground                   | mod+enter and mod+alt+enter   |
| composer.sendAndNewThread                 | mod+alt+enter                 |
| chat.new                                  | mod+n and mod+shift+o         |
| chat.newLocal                             | mod+shift+n                   |
| chat.newWithoutProject                    | mod+alt+n                     |
| chat.find                                 | mod+f                         |
| modelPicker.toggle                        | mod+shift+m                   |
| composer.host                             | mod+shift+h                   |
| composer.effort                           | mod+shift+e                   |
| composer.mode                             | mod+shift+a                   |
| composer.workspace                        | mod+shift+x                   |
| composer.branch                           | mod+shift+g                   |
| composer.previousWorktree                 | mod+shift+l                   |
| pullRequest.copyNumber                    | mod+shift+k                   |
| modelPicker.previousProvider              | mod+shift+arrowup             |
| modelPicker.nextProvider                  | mod+shift+arrowdown           |
| editor.openFavorite                       | mod+o                         |
| thread.previous                           | mod+shift+[                   |
| thread.next                               | mod+shift+]                   |
| thread.recent.next                        | ctrl+tab (desktop app)        |
| thread.recent.previous                    | ctrl+shift+tab (desktop app)  |
| thread.copyReference                      | mod+shift+c                   |
| thread.settle                             | mod+shift+s                   |
| thread.pin                                | mod+shift+p                   |
| thread.undo                               | mod+z                         |
| (jump to item 1 to 9)                     | mod+1 to mod+9 (desktop only) |
| usage.cost                                | c                             |
| usage.tokens                              | t                             |
| usage.limits                              | l                             |
| usage.period.day / week / month / quarter | mod+shift+1 / 2 / 3 / 4       |

Notes: dictation keys live on General, and the screenshot capture key lives on Screenshots. `capture.open` (`mod+shift+i`) and the Screenshots capture shortcut (both Shift keys) are two different capture bindings. What `capture.open` does was not traced.

---

## Screenshots

Route `/settings/snap-shot`. Desktop-only window capture that attaches to the draft. The code calls the feature "snapshots", "capture" and "screenshots". Component `SnapShotSettings` (`apps/web/src/components/settings/SnapShotSettings.tsx:402`). When there is no desktop bridge the whole group is disabled with "Only available in the desktop app." (`SnapShotSettings.logic.ts:115`).

### Screenshots (master switch)

- Label and helper: "Screenshots" (aria "Turn on snapshots"). "Capture a window and attach it to your current draft." (Linux without automatic capture: "Automatic capture isn't available here. Choose a window instead.")
- Control: switch, plus a setup button when OS permission is incomplete. Turning on opens a setup wizard unless capture is already ready.
- Default: off (`settings.ts:675`).
- Storage: Client. Key `snapShotEnabled`. Desktop only.
- Does: enables the capture hotkey in the desktop main process. Proof: `apps/desktop/src/snapShot/DesktopSnapShot.ts:1007`.
- Verdict: RENAME to one word everywhere ("Screenshots"). Keep off until the OS permissions are granted.
- Unclear: no.

### Include app text

- Label and helper: "Include app text". "Include text and controls when the app makes them available."
- Control: switch. Shown only after capture is on.
- Default: on. Storage: Client. Key `snapShotIncludeAccessibility`.
- Does: adds accessibility text to the capture. Proof: `DesktopSnapShot.ts:549`.
- Verdict: KEEP.
- Unclear: yes. "Controls" and "when the app makes them available" are vague.

### Capture shortcut

- Label and helper: "Capture shortcut". "Capture the window you're using without switching apps." (Linux picker: "Choose a window to capture from any app.")
- Control: key recorder with Save, Cancel and availability check.
- Default: both Shift keys (`settings.ts:287`).
- Storage: Client. Key `snapShotShortcut`.
- Does: Proof: `DesktopSnapShot.ts:1127`.
- Verdict: KEEP.
- Unclear: no.

### Shortcut action (Windows only)

- Label and helper: "Shortcut action". "Choose what the capture shortcut does."
- Control: menu: "Save the active window", "Open the snip tool".
- Default: Save the active window (`window`). Storage: Client. Key `snapShotShortcutAction`.
- Does: Proof: `DesktopSnapShot.ts:1045`.
- Verdict: KEEP.
- Unclear: no.

### Capture sound

- Label and helper: "Capture sound". "Choose the sound played when capture starts."
- Control: menu: "Off", "Whoosh (Default)", "Click", with preview buttons.
- Default: Whoosh. Internal ids are `soft-pop` and `camera-shutter`, so id and label differ.
- Storage: Client. Keys `snapShotPlaySound` (default true), `snapShotSound`.
- Does: Proof: `apps/web/src/components/desktop/SnapShotCoordinator.tsx:210`.
- Verdict: KEEP.
- Unclear: no.

### Capture flash

- Label and helper: "Capture flash". "Show a gentle cue on the captured window."
- Control: switch. Default: on. Key `snapShotFlash`.
- Does: Proof: `DesktopSnapShot.ts:505`.
- Verdict: MERGE with Capture animations into "Capture effects".
- Unclear: no.

### Capture animations

- Label and helper: "Capture animations". "Animate captured windows into your draft."
- Control: switch. Default: on. Key `snapShotAnimations`.
- Does: Proof: `DesktopSnapShot.ts:507`.
- Verdict: MERGE (see Capture flash).
- Unclear: no.

---

## Chats

Route `/settings/threads`. Defaults for new chats, how chats finish, helper agents and which model writes text. Panel body is `SettingsPanels.tsx:3545` to `3999`, plus `ProjectDefaultsSettings` (`category="general"`). This tab follows the computer and project picker, and many rows can be set per project.

### Model (New chats)

- Label and helper: "Model". "Default model for new chats. A project can use a different one." (in a project: "Model for new chats in this project.")
- Control: model picker plus a traits picker (effort and so on).
- Default: none, status "Automatic" (`settings.ts:1510`).
- Storage: Server + project override. Key `defaultModelSelection`.
- Does: model for new chats. Proof: `apps/web/src/components/settings/ProjectDefaultsSettings.tsx:146`.
- Verdict: KEEP.
- Unclear: yes. "Automatic" is not explained.

### Reply style

- Label and helper: "Reply style". "How the AI shapes replies. A project or a chat can use a different style."
- Control: select of style presets with their description.
- Default: `leonidas`. Storage: Server + project override. Key `replyStyle`.
- Does: Proof: `packages/provider-acp/src/server/adapter.ts:7482`.
- Verdict: KEEP.
- Unclear: no.

### Permissions

- Label and helper: "Permissions". "Default permissions for new chats. A project can use different ones."
- Control: select: "Supervised" (ask before commands and file changes), "Auto-accept edits", "Auto" (supported providers approve routine actions), "Full access" (allow commands and edits without prompts).
- Default: **Full access** (`packages/contracts/src/providerPolicy.ts:32`).
- Storage: Server + project override. Key `defaultRuntimeMode`.
- Does: Proof: `apps/server/src/serverRuntimeStartup.ts:306`.
- Verdict: DEFAULT-CHANGE to "Auto" for a safer start. Flag for the owner: full access as a first-run default is a product decision.
- Unclear: no.
- Phase 1 (2026-12-21): new chats start on Auto in a settings file the server creates new. A saved file without the key keeps Full access.

### Folder (New chats)

- Label and helper: "Folder". "Where new chats start. A project can use a different one." (builder mode adds "or its leonidas.json").
- Control: select: "Main folder", "New separate copy".
- Default: inherit, then the repo file, then Main folder. Storage: Server + project override. Key `defaultThreadEnvMode`.
- Does: Proof: `ProjectDefaultsSettings.tsx:221`.
- Verdict: KEEP.
- Unclear: yes. "Separate copy" is a worktree. The Maintenance tab explains it, this row does not.

### Submodules (builder mode only)

- Label and helper: "Submodules" (aria "Submodules for separate copies"). "How new separate copies fill in git submodules. A project or its leonidas.json can use a different one."
- Control: select: "All levels", "First level only", "Skip".
- Default: inherits, then all levels. Storage: Server + project override. Key `worktreeSubmodules`. Shown only when the setup state marks the user as a coder (`useBuilderMode.ts:11`).
- Does: Proof: `apps/server/src/git/GitManager.ts:791`.
- Verdict: MOVE to the Separate copies tab.
- Unclear: yes.

### Auto-continue after a usage limit

- Label and helper: "Auto-continue after a usage limit". "Off unless you turn it on. Applies to every chat that stops at a usage limit: it sends 2 minutes after the reset, with up to 2 retries."
- Control: switch.
- Default: off. The server forces it off once for older files (`apps/server/src/serverSettings.ts:819`).
- Storage: Server (per computer). Key `autoResumeLimitedThreads`.
- Does: resends the last turn after the limit resets. Proof: `serverSettings.ts:819`, and shared with mobile (`packages/client-runtime/src/state/sharedSettings.ts:17`).
- Verdict: MERGE with the next row into one select "When a chat hits a usage limit": Do nothing, Pause it, Pause and continue.
- Unclear: no.

### Pause chats that reach a usage limit

- Label and helper: "Pause chats that reach a usage limit". "Pause a chat that stopped at a usage limit until the limit resets. Use it with the setting above to continue when the chat wakes."
- Control: switch. Default: off. Server (per computer). Key `snoozeLimitedThreads`. A second control is in the inbox (`NotificationRules.tsx:99`).
- Verdict: MERGE (see above). Also remove the duplicate in the inbox window.
- Unclear: yes. "Above" breaks when rows move.

### Hand off full chats automatically

- Label and helper: "Hand off full chats automatically". "When a reply ends with the context 55% full, hand the chat off to a fresh session with a short brief. Off unless you turn it on."
- Control: switch. Default: off. Server (per computer). Key `autoHandoff`.
- Does: Proof: `apps/server/src/orchestration-v2/IdleCompactionService.ts:234`.
- Verdict: KEEP off. It changes the session under the user. Related keys `compactIdleThreads` and `retroIdleThreads` have no UI row (see the dead-keys list).
- Unclear: yes. "Context" and "hand off" are jargon.

### Mark merged chats as done

- Label and helper: "Mark merged chats as done". "Mark a chat as done when its pull request merges. A closed pull request also marks its chat as done."
- Control: switch. Shown only when every connected computer reports `threadAutoSettlement`.
- Default: on. Storage: Server + project override. Key `sidebarAutoSettleOnMerge`.
- Does: Proof: `apps/server/src/orchestration-v2/ThreadSettlementService.ts:254`.
- Verdict: KEEP.
- Unclear: no.

### Mark inactive chats as done

- Label and helper: "Mark inactive chats as done". "A chat in the sidebar with no activity for this long is marked as done by itself."
- Control: switch (on means the day count is set).
- Default: on, 3 days. Storage: Server + project override. Key `sidebarAutoSettleAfterDays`.
- Verdict: MERGE with the next row (the day count).
- Unclear: no.

### Days of no activity before a chat is marked as done

- Label and helper: "Days of no activity before a chat is marked as done". "New activity in a done chat brings it back."
- Control: number input, 1 to 90 days (`settings.ts:112`).
- Default: 3. Key `sidebarAutoSettleAfterDays`.
- Verdict: MERGE into the row above.
- Unclear: no.

### Add project starts in

- Label and helper: "Add project starts in" (aria "Start folder for Add project"). 'Leave empty to start in "~/" when the Add project window opens.'
- Control: text (path).
- Default: empty. Storage: Server (per computer). Key `addProjectBaseDirectory`.
- Does: Proof: `apps/web/src/components/CommandPalette.tsx:1116`.
- Verdict: MOVE to the Projects tab.
- Unclear: no.

### Snooze options

- Label and helper: "Snooze options". "Choices in every snooze menu, listed soonest first. Weekdays mean the next one after today."
- Control: list editor with a When select, Time, Amount and Unit, and a remove button per row.
- Default: in 1 hour, in 3 hours, today 18:00, tomorrow 09:00, Monday 09:00 (`settings.ts:153`).
- Storage: Server (per computer), shared with mobile. Key `snoozePresets` (`sharedSettings.ts:19`).
- Does: Proof: `apps/web/src/components/threadActionMenu.logic.ts:97`.
- Verdict: KEEP in Advanced.
- Unclear: no.
- Note: the search index sends "Snooze options" to `/settings/general` (`settingsSearch.ts:434`), but the row renders on this tab (`SettingsPanels.tsx:3595`). A search jump lands on the wrong tab.

### Default reasoning effort

- Label and helper: "Default reasoning effort". "How hard the AI thinks before it answers in new chats. A model that does not have the level you choose uses its own default. A level you pick in the message box wins."
- Control: select: "Model default", "Low", "Medium", "High".
- Default: Model default (null). Storage: Client. Key `defaultReasoningEffort`.
- Does: Proof: `ChatComposer.tsx:1254`.
- Verdict: KEEP. It is a client setting on a tab that is mostly server settings.
- Unclear: no.

### Model for writing text

- Label and helper: "Model for writing text". "Used for chat titles and other text that the AI writes on connected devices. The source control settings can use a different model."
- Control: model picker plus a traits picker.
- Default: Codex with `DEFAULT_TEXT_GENERATION_MODEL` and a reasoning effort option. Storage: Server + project override. Key `textGenerationModelSelection`.
- Does: Proof: `apps/server/src/ws.ts:3437`.
- Verdict: KEEP.
- Unclear: yes. "Other text" is vague.

### Chat title instructions

- Label and helper: "Chat title instructions". "Appended to the prompt for new and regenerated thread titles."
- Control: text area.
- Default: empty. Storage: Server + project override. Key `threadTitleInstructions`.
- Does: Proof: `apps/server/src/orchestration-v2/ThreadTitleRegenerationService.ts:188`.
- Verdict: KEEP.
- Unclear: yes. "Thread" and "prompt" are not the user's words.
- Note: the search index points this row to `/settings/general` (`settingsSearch.ts:830`), but it renders here.

### Advanced fold: Subagent models that start without asking

- Label and helper: "Subagent models that start without asking" (aria "Helper models that start without asking"). "A helper on a ticked model starts at once. Any other model shows a confirm card first. A model-tiers.json file in your AIOS overrides this list."
- Control: multi-select picker.
- Default: `claude-haiku-5-5`, `gpt-6-luna`, `gemini-3.8-flash`, `gemini-3.8-flash-low` and others (`packages/contracts/src/subagentSpawn.ts:15`).
- Storage: Server (per computer). Key `subagentFreeTierModels`.
- Does: Proof: `apps/server/src/ws.ts:1513`.
- Verdict: RENAME "Helper models that start without asking". The row title says "subagent", the rest of the section says "helpers".
- Unclear: yes. "AIOS" and "model-tiers.json" are internal.

### Advanced fold: Let agents start helpers on their own

- Label and helper: "Let agents start helpers on their own". "Off stops agents from starting helpers on their own. A helper you ask for in the chat still runs."
- Control: switch. Default: on. Server (per computer). Key `subagentAgentStartsEnabled`.
- Does: Proof: `apps/server/src/subagents/nativeSpawnGateLive.ts:90`.
- Verdict: KEEP.
- Unclear: no.

### Advanced fold: Helpers at once

- Label and helper: "Helpers at once". "Most helpers one chat runs at once. When you ask for more in the chat, that chat may run more."
- Control: number 1 to 8. Default: 2. Server (per computer). Key `subagentMaxRunningChildren`.
- Does: Proof: `nativeSpawnGateLive.ts:91`.
- Verdict: KEEP.
- Unclear: no.

### Advanced fold: Models agents never start as helpers

- Label and helper: "Models agents never start as helpers". "Agents never pick a ticked model as a helper. A banned entry in your AIOS model-tiers.json also applies."
- Control: multi-select. Default: empty. Server (per computer). Key `subagentBannedModels`.
- Does: Proof: `apps/server/src/subagents/nativeSpawnGateLive.ts:92`.
- Verdict: MERGE with the pinned list into one "Helper model preferences" editor (Prefer, Allow, Never).
- Unclear: yes (same "AIOS" wording).

### Advanced fold: Models agents prefer as helpers

- Label and helper: "Models agents prefer as helpers". "Agents try a ticked model first when it fits the job. A pinned entry in your AIOS model-tiers.json goes before these."
- Control: multi-select. Default: empty. Server (per computer). Key `subagentPinnedModels`.
- Does: Proof: `apps/server/src/mcp/OrchestratorMcpService.ts:3005`.
- Verdict: MERGE (see above).
- Unclear: yes.

### Advanced fold: Daily spend cap for agents

- Label and helper: "Daily spend cap for agents". "For API-key accounts: agents that a chat starts stop when their cost today reaches this amount. You get a warning at 80 percent. Subscription accounts use the usage limit instead."
- Control: number (US dollars).
- Default: 5 (`subagentSpawn.ts:13`). Server (per computer). Key `subagentDailyCapUsd`.
- Does: Proof: `OrchestratorMcpService.ts:3205`.
- Verdict: KEEP.
- Unclear: no.

### Advanced fold: Show replies as they are written

- Label and helper: "Show replies as they are written". Helper switches by value: "Text appears when the AI finishes its reply." or "Each paragraph or code block appears as soon as it is complete."
- Control: select: "Wait for the full reply", "Show finished paragraphs".
- Default: paragraph. Storage: Server + project override. Key `responseStreamingMode`.
- Does: Proof: `apps/server/src/serverSettings.ts:287`.
- Verdict: REMOVE the "turn" option unless a reason exists. Hardcode paragraph, which is the better experience.
- Unclear: yes. The label says "as they are written" but the selected option is "Wait for the full reply".

---

- Phase 1 (2026-12-21): Removed. Always paragraph by paragraph. The key `responseStreamingMode` stays in the schema but the server sets it to paragraph on load.

## Browser

Route `/settings/browser`. Whether the AI can use a browser, website logins and defaults for the built-in preview. Component `IntegrationsSettingsPanel view="browser"` (`IntegrationsSettings.tsx:1547`). The "Browser" section is disabled outside the desktop app: "Available only in the desktop app. Open Leonidas on your computer to use this."

### AI browser access

- Label and helper: "AI browser access". "Let the AI use the shared browser. A project can use a different setting." (project scope: "Let the AI in this project use the shared browser. This starts to work at the next reply.")
- Control: switch.
- Default: on (`settings.ts:1494`). Storage: Server + project override. Key `enableAgentBrowserAccess`.
- Does: Proof: `packages/shared/src/serverSettings.ts:110` (deprecated reader, project settings resolve it).
- Verdict: KEEP.
- Unclear: yes. "The shared browser" is undefined at this point.

### Shared browser (Website logins section)

- Label and helper: "Shared browser". Multi-line text: "Use one website login profile on {computer}. Sign-ins stay on that server, including when you connect from a phone." "Disconnect keeps saved logins. Your normal Chrome profile stays separate." "Provider support requires Leonidas Preview tools. Providers without those tools cannot use this connection." plus state notes.
- Control: switch plus an "Open shared browser" button when on.
- Default: off. Storage: Server (per computer). Key `enableSharedBrowser`.
- Does: Proof: `apps/server/src/serverSettings.ts:593`. Only active when AI browser access is also on.
- Verdict: RENAME "Keep website logins for the AI". MERGE its explanation into AI browser access.
- Unclear: yes. Helper is four paragraphs.

### Browser profiles

- Label and helper: "Browser profiles". "Profiles keep cookies and logins apart. Incognito data is deleted when you close the app."
- Control: list editor with add, rename, set default, clear data, delete and an import wizard (`BrowserImportWizard`).
- Default: only the built-in profiles (`default`, `incognito`). Storage: Client. Key `browserProfiles`.
- Does: Proof: `apps/web/src/browser/browserDefaults.ts:35`.
- Verdict: KEEP.
- Unclear: no.

### Default browser profile

- Label: "Default browser profile". No separate row. It is chosen in the profile menu ("Set as default", `IntegrationsSettings.tsx:1390`).
- Default: `default` (`settings.ts` constant at line 32 of the browser constants file). Storage: Client. Key `browserDefaultProfileId`.
- Does: Proof: `apps/web/src/browser/BrowserProfileReporter.tsx:13`.
- Verdict: KEEP, inside the profiles list. The search index has a separate item that jumps to the list.
- Unclear: no.

### Default browser viewport

- Label and helper: "Default browser viewport". "Tab size for you and the AI. “Fill” fits the panel. Other sizes show the device toolbar."
- Control: select: "Fill panel", "Responsive", device presets; width and height number fields and a rotate button for custom sizes.
- Default: Fill panel (`settings.ts:338`). Storage: Client. Key `browserDefaultViewport`.
- Does: Proof: `apps/web/src/browser/browserDefaults.ts:37`.
- Verdict: KEEP.
- Unclear: no.

### Default browser zoom

- Label and helper: "Default browser zoom". "Page zoom applied to new browser tabs."
- Control: select of 17 levels from 25% to 500% (`packages/contracts/src/preview.ts:111`).
- Default: 100%. Storage: Client. Key `browserDefaultZoomFactor`.
- Does: Proof: `browserDefaults.ts:38`.
- Verdict: KEEP.
- Unclear: no.

### Default browser appearance

- Label and helper: "Default browser appearance". "The color scheme that web pages use. “System” follows the setting of your computer."
- Control: select: "System", "Light", "Dark".
- Default: System. Storage: Client. Key `browserDefaultAppearance`.
- Does: Proof: `browserDefaults.ts:39`.
- Verdict: KEEP.
- Unclear: no.

### Browser recording frame rate

- Label and helper: "Browser recording frame rate". "Top recording speed. 30 fps uses less CPU and storage. 60 fps looks smoother."
- Control: select: 30, 60.
- Default: 30. Storage: Client. Key `browserRecordingFrameRate`.
- Does: Proof: `apps/web/src/browser/browserRecording.ts:559`.
- Verdict: REMOVE. Hardcode 30, or auto-pick.
- Unclear: yes. "fps" is jargon.
- Phase 1 (2026-12-21): Removed. Always 30. Key `browserRecordingFrameRate` deleted.

### Show key presses in recordings

- Label and helper: "Show key presses in recordings". "Show the keys you press in new recordings. Password fields are not shown."
- Control: switch. Default: off. Client. Key `browserRecordingShowKeyPresses`.
- Does: Proof: `browserRecording.ts:640`.
- Verdict: MERGE with the mouse row into "Show my input in recordings".
- Unclear: no.

### Show mouse presses in recordings

- Label and helper: "Show mouse presses in recordings". "Show mouse clicks and held buttons in new recordings."
- Control: switch. Default: off. Client. Key `browserRecordingShowMousePresses`.
- Does: Proof: `browserRecording.ts:641`.
- Verdict: MERGE (see above).
- Unclear: no.

### Open links in

- Label and helper: "Open links in". "Where links in the chat and terminal open. To open a link in your default browser, hold ⌘ or Ctrl and click it."
- Control: select with two values, `system` and `app`. Option labels not read.
- Default: system (`settings.ts:346`). Storage: Client. Key `browserLinkTarget`.
- Does: Proof: `apps/web/src/browser/browserLinkTarget.ts:41`.
- Verdict: KEEP.
- Unclear: no.

### Auto-show floating preview

- Label and helper: "Auto-show floating preview". "Show the floating preview when the AI opens a browser or device. The AI can choose not to."
- Control: switch. Default: on (`settings.ts:339`). Client. Key `browserAutoShowFloatingPreview`.
- Does: Proof: `browserDefaults.ts:40`.
- Verdict: KEEP.
- Unclear: no.

### Calendars (section, not a setting)

- Section "Calendars" with a "Connect a calendar" button and a list of connected calendars. Component `apps/web/src/components/calendar/CalendarSettingsSection.tsx:16`. Status and actions, not settings. It does not belong on a Browser tab: MOVE to a Calendar or Connections tab.

---

## Devices

Route `/settings/devices`. Phone simulators and emulators for the AI. Component `DeviceIntegrationSettings` in `IntegrationsSettings.tsx:630`. Row controls are disabled for a project scope and when the user lacks write access.

### Device hub

- Label and helper: "Device hub". "Turn this on to open simulators and emulators on this computer, or on another computer you connect to."
- Control: switch with tool version badges and setup progress.
- Default: off. Storage: Server (per computer). Key `enableDeviceSupport`.
- Does: Proof: `apps/server/src/device/DeviceService.ts:192`.
- Verdict: MERGE with "AI device access" into one row: off, you only, you and the AI.
- Unclear: yes. "Hub" is not a user word.

### Simulator support

- Label: "Simulator support". Status for iOS and Android with a "Refresh" button. Shown after the hub is revealed. Helper appears only with more than one computer.
- Control: button. Status display, not a setting.

### AI device access

- Label and helper: "AI device access". "Let the AI in new chats on this computer start and control devices. Leonidas sets up the tools it needs."
- Control: switch with tool versions.
- Default: off. Storage: Server + project override. Key `enableAgentDeviceAccess`.
- Does: Proof: `DeviceService.ts:193`.
- Verdict: MERGE (see Device hub).
- Unclear: no.

### Computers that run devices

- Label and helper: "Computers that run devices". "Add remote computers that have a phone simulator or emulator. The chosen computers connect over SSH and set up the device tools for you."
- Control: list editor (add, edit, remove, machine details, connection check).
- Default: empty. Storage: Server (per computer). Key `deviceHosts`.
- Does: Proof: `apps/server/src/ws.ts:2876`.
- Verdict: KEEP.
- Unclear: yes. "SSH" needs a plain explanation.

### EAS Simulator (not in the search index)

- Label and helper: "EAS Simulator". "Run iOS Simulators in Expo's cloud from this environment. Sessions bill the Expo account until they stop, so each host limits how many run and for how long. Editing or removing a host stops its running sessions."
- Control: list editor. Storage: Server (per computer). Key `easDeviceHosts` (secrets in `apps/server/src/settingsSecrets.ts:154`).
- Verdict: MOVE to a Developer or Labs area. Paid cloud feature and "environment" is jargon.
- Unclear: yes. Presence on this tab was not confirmed from the render tree. The component exists, so this row is listed from its source.

---

## Tools

Route `/settings/tools`. Extra tools for the AI. Component `McpServersSettingsPanel` (`McpServersSettings.tsx:24`).

### MCP servers

- Label and helper: "MCP servers". "Tools every AI service can use. New chats pick up changes."
- Control: list editor with an add button, an on/off switch per server, an options menu, and a form (HTTP or stdio, URL, optional fields).
- Default: none. Storage: Server (per computer). Key `mcpServers`. Locked in a project scope or without write access.
- Does: Proof: `apps/server/src/mcp/McpSessionRegistry.ts:93`.
- Verdict: RENAME "Extra tools (MCP servers)".
- Unclear: yes. "MCP" is jargon.

### Image approval

- Label and helper: "Image approval". "Ask once per chat before an agent makes images. A model install always asks."
- Control: switch.
- Default: on (the UI uses `?? true`, `ImageApprovalSetting.tsx:44`). Storage: server image service via RPC, primary computer only. Not in `ServerSettings`.
- Does: Proof: `apps/server/src/images/ImageService.ts:81`.
- Verdict: KEEP.
- Unclear: no.

---

## Scheduled tasks

Route `/settings/scheduled-tasks`. No settings page any more.

### How a user reaches it

- The route is not in `SETTINGS_NAV_GROUPS` (`settingsSearch.ts:115`). It has a nav icon entry (`SettingsSidebarNav.tsx:113`) and a section label (`settingsSearch.ts:98`), but no group lists it. It has no search items and the scope map sets it to null (`settingsSearch.ts:1331`).
- Opening it redirects (replace) to `/automations`, and a `taskId` opens that task there. Proof: `apps/web/src/routes/_chat.settings.scheduled-tasks.tsx:7` and `apps/web/src/components/automations/automations.logic.ts:137`. The comment says old links and saved chat messages still land here.
- No in-app link to `/settings/scheduled-tasks` was found in `apps/web/src`, `apps/desktop/src` or `apps/server/src`. The mobile app has a deep link named `scheduled-tasks` (`apps/mobile/src/Stack.tsx:345`).
- Verdict: REMOVE the nav icon and the label from the settings maps. Keep the redirect for old links.
- Rows on this tab: 0.

---

## Rows that are actions or status displays, not settings

- General: Reset dictation shortcuts, Your install ID and privacy notice (Copy ID, Read the privacy notice), Invite code, Board {code}, Reset notification (section button), Voice dictation buttons (key management).
- Appearance: Themes buttons (Import, Duplicate, Edit, Export), Reset to Leonidas, Reset sliders, Typography "Advanced" (view toggle only).
- Keyboard shortcuts: Search keyboard shortcuts, per-row Reset menu.
- Screenshots: setup wizard button, shortcut Save and Cancel.
- Browser: Open shared browser, Calendars section (Connect a calendar, list), browser profile Clear data and Import.
- Devices: Simulator support (status and Refresh), device tool version badges.
- Tools: MCP server add and options menu.
- Scheduled tasks: none, redirect only.

---

## Hidden behavior hardcoded today (candidate new settings)

- Proactive panels thresholds: opens Changes at 3 files or 50 lines. Code near `apps/web/src/components/ChatView.tsx:5364`. Thresholds not traced to a constant.
- Context 55% handoff trigger: schema comment at `packages/contracts/src/settings.ts` (`autoHandoff`) and `IdleCompactionService.ts:234`.
- Retro threshold of 200K tokens in a Claude chat: `settings.ts` comment on `retroBeforeArchive`.
- Auto-continue timing: 2 minutes after the reset and 2 retries, hardcoded, shown only in helper text (`SettingsPanels.tsx:3551`).
- Subagent quota block percent: `subagentQuotaBlockPercent` (default 90) is read in `apps/server/src/mcp/toolkits/insight/handlers.ts:96` and has no UI row.
- Subagent warning at 80 percent of the daily cap: text in the helper, code location not traced.
- Browser search engine and custom search URL: keys `browserSearchEngine` and `browserCustomSearchUrl` are read in `packages/shared/src/preview.ts:138` and are in the reset list (`SettingsPanels.logic.ts:117`), but no row exists on the Browser tab.
- Dictation on macOS: the hook has Mac defaults (`Fn+Space`, `Fn`) but the recorder UI is Windows only (`DictationTriggerSettings.tsx:141`).
- Skill pick time budget per engine: constants at `apps/server/src/workspace/SkillPick.ts:22`.
- Details panel sections order and folded sections: keys `detailsPanelSectionOrder` and `detailsPanelFoldedSections` default folded to `subagents` and `automations` (`settings.ts:595`). Set only by dragging, no row.
- Sidebar thread sort order and preview count: `sidebarThreadSortOrder` (`useThreadActions.ts:295`) and `sidebarThreadPreviewCount` (default 6) only appear in the reset list (`SettingsPanels.tsx:756`), no row.
- Wallpaper upload types and size limits (`WALLPAPER_UPLOAD_TYPES` in `WallpaperSettings.tsx`).

---

## Dead or orphan settings

Keys with no row on any tab checked, or rows nothing reads:

- `usageControlIcon`, `contextWindowMeterEnabled`, `composerToolbarCollapsed`: in `ClientSettingsSchema` (`settings.ts:580`, `602`, `636`). No reader found in `apps/web/src`, `apps/desktop/src`, `apps/server/src`, `packages/shared` or `packages/client-runtime/src`. Dead on the web app.
- `usageOverlayEnabled`: only read by the mobile preferences type (`apps/mobile/src/persistence/mobile-preferences.ts:54`). No web reader.
- `composerToolbar`: not searched separately. Treat as unconfirmed.
- `browserSearchEngine`, `browserCustomSearchUrl`: have readers, no row (see above).
- `sidebarThreadPreviewCount`: has a default and reset logic, no row, and no reader found outside the settings files.
- `compactIdleThreads`, `retroIdleThreads`, `threadDigestMode`, `sidebarAutoSettleKeepPullRequests`: read by the server (`IdleCompactionService.ts:56`, `DigestService.ts:45`, `ThreadSettlementService.ts:271`), but none has a row on the 11 tabs checked.
- `mailNotificationsEnabled`: row lives in Mail settings (`apps/web/src/components/mail/MailSettings.tsx:62`), not here. Not dead.
- `MobileAppSettingsRow` (`apps/web/src/components/settings/MobileAppSettingsRow.tsx:23`): the component exists and the search index has an item "Mobile app" pointing at `/settings/general` (`settingsSearch.ts:857`), but no file renders it. A search for it lands on a missing row.
- Search items that point at the wrong tab: "Snooze options" and "Chat title instructions" point at `/settings/general` but render on `/settings/threads`.
- `ScheduledTasksSettings.tsx`: only helper functions are imported by Automations (`apps/web/src/components/automations/AutomationsPage.tsx:44`). Nothing renders it as a settings panel.
- Search item "Default browser profile" has no separate row (the control is inside the profiles list).

## Facts not confirmed

- Where the theme choice is stored (key not read).
- Which code applies `notificationVolume` and which code draws the in-app notification toast.
- Whether the EAS Simulator section is rendered on `/settings/devices` (the render tree under `DeviceHostsSettings` was not read to the end).
- The exact labels of the "Open links in" options, and the Auto-pick "Automatic" runtime order past the server comment at `SkillPick.ts:113`.
- What `capture.open` (`mod+shift+i`) does compared with the Screenshots capture shortcut.
- Whether `composerToolbar` has a reader.
