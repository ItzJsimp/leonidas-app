# Settings inventory: Agents, Code and System tabs

> Phase 2 (2026-12-23) moved these rows into 12 tabs. The tab names below are the old ones. For the current place of a row, read the tab map in [README.md](./README.md).

Twelve tabs: AI services, Models, Project, Git, Separate copies, Computers, Sharing and access, Task limits, Maintenance, Labs, About, Archived chats.
Written 2026-12-21 from the source. All paths are repo-relative. No source file was changed.

## How to read this file

Each H3 is one row a user sees. Fields, in order: label and helper text, control, shipped default, storage and scope, what it really does (with one file:line), draft verdict, unclear flag.

Verdict words: KEEP, DEFAULT-ON, DEFAULT-CHANGE, REMOVE, MERGE, MOVE, RENAME.

Line numbers were true on the day of writing. Treat them as pointers. Paths that start with `settings/` mean `apps/web/src/components/settings/`.

## The scope model in plain words

The Settings page has a scope picker. It keeps three parts in the URL: `project`, `machine`, `checkout` (`apps/web/src/components/settings/settingsScope.ts:8`).

- Nothing picked: "All computers". A change is written to every connected computer.
- A computer picked: only that computer.
- A project picked (optionally with a computer): the project's folders on those computers.
- A project plus one folder (a checkout) picked: exactly that folder on its computer.
- A stale pick (project or computer gone) reads as "unavailable". It never widens a write to "all" (`settingsScope.ts:51`).

Where a value lives:

- Server settings live on each computer, in its own settings file. The page reads one computer to show values and writes the same patch to every computer in scope (`apps/web/src/components/settings/scopedSettings.ts:60`, `:70`). If computers disagree, the control shows "Mixed" (`scopedSettingsAreMixed`, `scopedSettings.ts:132`).
- Client settings live in this browser or device only (local storage). They never reach other computers.
- Project overrides: some server keys may be set per project. The list is `PROJECT_SCOPED_SERVER_SETTING_KEYS` (`packages/contracts/src/settings.ts:1280`). The order of winners is: project value, then the repository file (`leonidas.json`, older name `t3.json`), then the computer value, then the built-in default. The four layers are named in `apps/web/src/components/settings/SettingInheritance.tsx:23`.
- Team defaults: on a fresh settings file the server fills three keys with this fork's own values instead of the schema defaults: `continueThreadsAfterServerUpdate` true, `branchNamingMode` "semantic", and storage cleanup of 14 days (separate copies), 14 days (browser artifacts) and 30 days (logs) (`packages/shared/src/serverSettings.ts:44`). Rows whose shipped default differs from the schema default say so below.
- Rows that show a scope pill ("serverScoped" in code) fan out as described. Client rows and action rows do not.

Sidebar groups (`settings/settingsSearch.ts:117`): AI (AI services, Models), Code (Project, Git, Separate copies), Connections (Computers, Sharing and access), and a last group (Task limits, Maintenance, Labs, About, Archived chats). Project only shows when a project or checkout is chosen.

---

## AI services (`/settings/providers`)

Purpose: connect AI accounts (Claude, ChatGPT/Codex, Gemini and others) on one computer, tune each account, and see status and usage.

Route: `apps/web/src/routes/_chat.settings.providers.tsx` renders `ProviderSettingsPanel` for ONE computer (the chosen one). It does not render `ConnectionsSettings.tsx`; that file serves Computers and Sharing and access.

Page layout: a section "AI services and accounts" (connect tiles plus account groups), then "Usage by AI service", then "Advanced". Each account opens a card (display name, version, setup, advanced fields, extra variables, models).

### AI services and accounts: connect tiles and account list

- Label and text: section title "AI services and accounts". Empty text: "Connect an account to start. Use the plan you already pay for." (`settings/ProviderSettingsPanel.tsx:1196`). Dialog "Connect an account": "Use the plan you already pay for. Nothing extra to set up." (`settings/ConnectAccountDialog.tsx:192`).
- Control: tiles (Claude "Pro, Max or Team plan", ChatGPT "Plus, Pro or Team plan", Google Gemini "Any Google account", plus a "More services" button), a plus button "Connect an account", and a per-account menu (rename, turn on or off, open settings, remove) (`settings/ConnectAccountDialog.logic.ts:13`, `settings/ProviderAccountGroups.tsx:150`).
- Default: no accounts. Per-driver `enabled` defaults from the schema: Codex true, Claude true, OpenRouter false, Ollama false, Antigravity false (`packages/contracts/src/settings.ts:810`, `:866`, `:924`, `:987`).
- Storage and scope: server settings `providerInstances`, per computer. A project can also switch an account off (`ProjectProviderInstanceOverride`, `settings.ts:1311`).
- What it does: each account is a "provider instance" the server runs with its own sign-in. The enable switch decides whether its models reach the model picker. Proof: `settings/ProviderSettingsPanel.tsx:1170` (toggle calls `applyInstanceUpdate`).
- Verdict: KEEP. The tiles are the right first screen.
- Unclear: no. ("More services" is vague but harmless.)

### Account card: Display name

- Label and text: "Display name" with a status line (sign-in state, "Signed in as ..."). Placeholder is the service name or "Account name" (`settings/ProviderInstanceCard.tsx:1001`, `:1063`).
- Control: text (committed on blur), plus an accent colour picker.
- Default: empty (the service name is used).
- Storage and scope: `providerInstances[id].displayName` and `accentColor`, server settings, per computer.
- What it does: the name and colour shown in the model picker and lists. Proof: `settings/ProviderInstanceCard.tsx:1058`.
- Verdict: KEEP.
- Unclear: no.

### Account card: Version

- Label and text: "Version" with the installed version and "Up to date", an update notice, or "Latest version not checked" (`settings/ProviderInstanceCard.tsx:1070`).
- Control: status plus a button "Update now" or "Install <version>".
- Default: not applicable (status).
- Storage and scope: read from live provider status on the server. The button runs an update on that computer.
- What it does: shows if the AI program is old and can install an update. Proof: `settings/ProviderInstanceCard.tsx:1096`.
- Verdict: KEEP (action and status, not a setting).
- Unclear: no.

### Account card: Reset credits

- Label and text: "Reset credits", no helper text (`settings/ProviderInstanceCard.tsx:1112`). Shown only if the provider reports reset credits.
- Control: a credits widget with a button.
- Default: not applicable.
- Storage and scope: runs a server action. No stored setting.
- What it does: spends a reset credit on the account's usage window. Proof: `settings/ProviderInstanceCard.tsx:1114`.
- Verdict: KEEP (action).
- Unclear: yes. "Reset credits" does not say what is reset or what it costs.

### Per-account fields: the pattern (binary path, home folder, launch arguments)

Every driver follows this pattern. The fields come from each driver's settings schema and are drawn by `settings/ProviderSettingsForm.tsx` (controls: text, password, select, switch, textarea; `ProviderSettingsForm.tsx:383` to `:526`). They show inside a folded "Advanced" section (`settings/ProviderInstanceCard.tsx:1160`, `:1175`, `:1190`). Fields marked hidden in the schema never show.

- Label and text: title and description come from the schema annotation. Typical: "Binary path" with "Path to the <tool> binary used by this instance." (`packages/contracts/src/settings.ts:815`).
- Control: text input, placeholder is the tool name. Empty means "use the tool on PATH".
- Default: empty string (`makeBinaryPathSetting`).
- Storage and scope: `providerInstances[id].config.<field>`, server settings, per computer.
- What it does: tells the server which program to launch and with what folder or arguments. Proof: field list built by `deriveProviderSettingsFields(driverOption)` at `settings/ProviderInstanceCard.tsx:1175`.
- Verdict: KEEP, folded (already is). Normal users never need it.
- Unclear: yes for "Launch arguments" and the folder fields. They assume CLI knowledge.

Provider-specific extras (only fields that show; hidden ones omitted):

- Codex (`settings.ts:805`): Binary path ("Path to the Codex binary used by this instance."), "CODEX_HOME path" ("Custom Codex home and config directory."), "Shadow home path" ("Account-specific Codex home. Keeps auth.json separate while sharing state from CODEX_HOME."), "Launch arguments" ("Additional CLI arguments passed to codex app-server on session start."). Managed Codex accounts also get a Setup block with "ChatGPT account", "Codex file location", "Codex data folder" ("Codex keeps shared settings and chats here. The setting name is CODEX_HOME."), "AI account data folder" (`settings/CodexSetupSection.tsx:869`, `:1006`, `:1023`, `:1038`).
- Claude (`settings.ts:864`): Binary path, "CLAUDE_CONFIG_DIR path" ("Custom Claude home and config directory. Keeps .claude.json and .claude separate."), "Auto-compact after" ("Compact after 100,000 to 1,000,000 tokens. Leave empty to use Claude's default."), "Launch arguments" (placeholder "e.g. --chrome"). Auto-compact is the one real user-facing knob here.
- OpenRouter (`settings.ts:922`): "OpenRouter API Key" (password; "Create a key at openrouter.ai/keys and paste it here. OpenRouter Free Model Router is the default; paid models are billed per token."). Base URL, binary, home and launch args are hidden.
- Ollama (`settings.ts:985`): "Ollama address" ("Where Ollama runs on this computer. The default port is 11434. Pull models with `ollama pull`."), default `http://127.0.0.1:11434`. The rest is hidden.
- Antigravity (`settings.ts:1048`): "Sign-in method" select (Google account, Gemini Enterprise, Gemini API key, Agent Platform (Vertex AI); default "Google account"), "API key", "GCP project", "GCP location", "Binary path".
- Cursor (`packages/provider-cursor/src/settings.ts`): every field is hidden. Shows only a "Cursor account" note when `CURSOR_API_KEY` is set (`settings/ProviderSettingsPanel.tsx:1010`).
- Grok: "Binary path" only (`packages/provider-grok/src/settings.ts:15`).
- Muse: "Binary path" ("Path to the Muse Code binary on this environment. Sign in with muse login on that host.").
- OpenCode: "Binary path", "Server URL" ("Leave blank to let Leonidas spawn the server when needed."), "Server password" ("Stored separately on the host.").
- Pi: "Binary path", "Launch arguments" ("Additional CLI arguments passed to pi --mode rpc on session start.").
- ACP registry agents (`packages/provider-acp-registry/src/settings.ts:12`): "ACP source" select (ACP Registry, Local command; default Registry), "Registry agent ID", "Executable override", "Authentication method". Plus a session management section (`settings/AcpSessionManagementSection.tsx`).

### Account card: Setup (environment fields)

- Label and text: "Setup" section. Rows depend on the driver. Example: "Add your <service> API key": "Create a key on your account page, then paste it here. It stays on this computer." (`settings/ProviderSettingsPanel.tsx:1405`).
- Control: secret text per field, with a clear button (`settings/ProviderInstanceCard.tsx:269`).
- Default: empty.
- Storage and scope: `providerInstances[id].environment` variables, server settings, per computer. Secrets are redacted on read.
- What it does: injects environment variables into the AI program. Proof: `settings/ProviderInstanceCard.tsx:234` (`nextProviderEnvironmentWithFieldValue`).
- Verdict: KEEP.
- Unclear: no.

### Account card: Extra settings, Variables

- Label and text: section "Extra settings", row "Variables": "API keys, web addresses, and other settings for this AI account." (`settings/ProviderInstanceCard.tsx:399`).
- Control: list editor. Each line has a name (placeholder `VARIABLE_NAME`), a value, a "secret" checkbox and a remove button.
- Default: empty list.
- Storage and scope: `providerInstances[id].environment`, per computer.
- What it does: free-form environment variables for the AI program. Proof: `settings/ProviderInstanceCard.tsx:418`.
- Verdict: RENAME to "Environment variables". "Extra settings" and "Variables" are vague.
- Unclear: yes.

### Account card: Models (show, favourite, order, custom models)

- Label and text: section "Models": "Model choices and custom models are saved on the chosen computer. All connected devices share them." (`settings/ProviderInstanceCard.tsx:1224`). Search box "Filter models".
- Control: per model: a show switch ("Show <model> in the model picker"), favourite star, move up and down, edit, remove (custom models only). An add-custom-model input (placeholder depends on the driver).
- Default: all models visible, none favourite, provider order.
- Storage and scope: `providerModelPreferences` (hidden models, order) and `favorites` in server settings (`settings.ts:1471`, `:1472`). Custom models sit in `providerInstances[id].config.customModels`. Per computer, shared by every device that connects to it.
- What it does: controls what appears in the model picker and in what order. Proof: `settings/ProviderModelsSection.tsx:618` (visibility switch).
- Verdict: KEEP.
- Unclear: no.

### Usage by AI service: Cursor account usage

- Label and text: "Cursor account usage": "Read your Cursor login from the macOS Keychain. Then Leonidas shows the history and the monthly limits of the account. macOS may ask you to allow access." (`settings/UsageProviderSettings.tsx:78`).
- Control: switch. Mac connections only (`macProviderSettingsOnly` in the search index).
- Default: off (`cursorKeychainUsageEnabled`, `settings.ts:1722`).
- Storage and scope: server settings, per computer. Read at `packages/provider-cursor/src/server/driver.ts:81`.
- What it does: lets the server read the Cursor token from the keychain to fetch usage numbers.
- Verdict: KEEP off. It triggers a system prompt.
- Unclear: no.

### Usage by AI service: usage sources and "Add usage source"

- Label and text: "No usage sources yet." / "Click Add usage source to show the usage of more AI accounts." (`settings/UsageProviderSettings.tsx:92`). Dialog fields: "Source URL" (placeholder `https://hub.example.ts.net:8318`), "Management key", "Label (optional)" (`settings/AddUsageLimitSourceDialog.tsx:106` to `:127`).
- Control: dialog with three text fields. Each source row has a remove button.
- Default: none (`usageLimitSources`, `settings.ts:1714`).
- Storage and scope: server settings, per computer. The management key is a secret setting.
- What it does: pulls usage numbers from another usage hub (a proxy that reports limits for accounts). Proof: `settings/AddUsageLimitSourceDialog.tsx:70`.
- Verdict: KEEP, folded under Advanced. Most users have none.
- Unclear: yes. "Usage source" and "Management key" assume you know the hub.

### Advanced: Status check interval

- Label and text: "Status check interval": "Update the status, versions, and models of the AI services in the background. Set to 0 to turn this off." A tooltip says the Background activity setting decides whether the check can run (`settings/ProviderSettingsPanel.tsx:1270` to `:1280`).
- Control: number field in seconds, step 30 (`settings/SettingsPanels.logic.ts:274`).
- Default: 300 seconds (5 minutes) under the Balanced profile (`settings.ts:1188`). Performance 60 s, Battery saver 900 s (`packages/shared/src/backgroundActivitySettings.ts:26` to `:57`).
- Storage and scope: server setting `backgroundActivity.overrides.providerHealthRefreshInterval`, per computer (not a project key). The same value is also editable in the Maintenance "Background activity" dialog.
- What it does: how often the server re-reads provider status, versions and models. Proof: `apps/server/src/serverSettings.ts:216`.
- Verdict: MERGE with Maintenance "Background activity" (one place for all check times). Keep a link here.
- Unclear: yes. The tooltip points to "Advanced in General settings", but that control now lives on Maintenance.
- Phase 1 (2026-12-21): Removed. Standalone row gone. It stays in the Background activity dialog.

### Refresh and update-all actions

- Label and text: button "Refresh AI service status" with a "last checked" time, and `ProviderUpdatesAction` (update all) beside it (`settings/ProviderSettingsPanel.tsx:1173` to `:1193`).
- Control: buttons.
- Default: not applicable.
- Storage and scope: actions on the chosen computer.
- What it does: forces a provider status read now. Proof: `settings/ProviderSettingsPanel.tsx:1180`.
- Verdict: KEEP (actions).
- Unclear: no.

### Device tabs (computer picker)

- Label and text: tab strip with aria-label "Devices" (`settings/ProviderSettingsPanel.tsx:393`). Empty states: "Device unavailable: Connect this device again to set up its AI services, or choose another device." and "No connected devices".
- Control: tabs.
- Default: the computer chosen by the scope picker.
- Storage and scope: UI only.
- What it does: picks which computer's AI services are shown. Duplicates the global scope picker.
- Verdict: MERGE with the scope picker (one way to choose a computer).
- Unclear: yes. The text says "device" while the rest of the app says "computer".

---

## Models (`/settings/models`)

Purpose: manage local AI models that run through Ollama. The page has no stored settings. Every row is a status or an action. Component: `settings/ModelsSettings.tsx`.

### Hardware pills (GPU, Memory, Model drive, Ollama)

- Label and text: "GPU", "Memory", "Model drive", "Ollama" with tooltips. Example: "The drive that holds your model files. Downloads need free space here. A hard disk is blocked because it loads models too slowly." (`settings/ModelsSettings.tsx:69`).
- Control: status display.
- Default: not applicable.
- Storage and scope: read live from the computer. No storage.
- What it does: shows what the PC can run. The first reading takes a few seconds ("reading").
- Verdict: KEEP (status).
- Unclear: no.

### Ollama account is off notice

- Label and text: "The Ollama (local) account is off, so these models are not in the chat picker yet." with a button "Turn on" (`settings/OllamaAccountNotice.tsx:55`).
- Control: button.
- Default: the Ollama account ships off (`settings.ts:987`).
- Storage and scope: writes `providerInstances.ollama.enabled` on this computer.
- What it does: enables the Ollama account so installed models show in the chat picker. Proof: `settings/OllamaAccountNotice.tsx:30`.
- Verdict: DEFAULT-ON. Turn the Ollama account on automatically when Ollama is found running. Today a user can install a model and still not see it in chat.
- Unclear: no.

### Start Ollama banner

- Label and text: "Ollama is not running. Start Ollama to see your models and download new ones." with a button "Start Ollama" (`settings/ModelsSettings.tsx:296`).
- Control: button.
- Default: not applicable.
- Storage and scope: runs a server action.
- What it does: starts the local Ollama process. Disabled while a port problem is reported.
- Verdict: KEEP (action).
- Unclear: no.

### PC advisor

- Label and text: "PC advisor", button "Check my PC". Tooltip: "List the programs that hold the most memory. It only reads. It never stops a program." Hint: "See which programs use your video and system memory before you run a large model." (`settings/PcAdvisorCard.tsx:74` to `:97`).
- Control: button (one read per click).
- Default: not applicable.
- Storage and scope: none.
- What it does: lists memory-heavy programs with plain hints.
- Verdict: KEEP (tool).
- Unclear: no.

### Compare models

- Label and text: "Compare models": "Both models answer one prompt. You see the answers as A and B and pick the better one. Then the names show." Fields "Model 1", "Model 2", prompt box "Write the prompt both models answer" (`settings/ModelCompareCard.tsx:112` to `:126`).
- Control: two selects, a textarea (max 4000 characters, `ModelCompareCard.tsx:126`), buttons A, B and Tie.
- Default: not applicable.
- Storage and scope: runs on the server. Where the pick is recorded was not checked.
- What it does: a blind side-by-side test of two installed models.
- Verdict: KEEP. Could MOVE to a tools area because it is not a setting.
- Unclear: no.

### Token report

- Label and text: "Token report": "See how many cloud tokens a local model could have taken. It reads counts only, never your messages." Buttons "7 days", "30 days", "Check my usage" (`settings/TokenReportCard.tsx:42` to `:72`).
- Control: buttons.
- Default: 7 days.
- Storage and scope: none. Reads counts on the server.
- What it does: estimates savings if a local model replaced cloud use.
- Verdict: KEEP (tool). MOVE next to the usage pages if that is where cost is shown.
- Unclear: no.

### Models table (Get, Run, Stop, Test, Delete, Cancel)

- Label and text: columns "Model", "Fit", "Size", "Speed", "BenchLM". Tooltips: Run "Load this model into memory now, so the first chat reply is fast. Choose it in the model picker to chat."; Stop "Unload this model from memory to free it for other apps."; Test "Run a short test to measure how fast this model answers on your PC. The first test can take a minute while the model loads."; Delete "Delete this model from your disk. You can download it again later." (`settings/ModelsSettings.tsx:111` to `:150`).
- Control: row buttons. A large download opens a confirm "Download this large model?". Delete opens "Delete this model?".
- Default: not applicable.
- Storage and scope: Ollama on this computer holds the models. Speed and fit come from the server (`apps/server/src/localModels/LocalModelsEngine.ts`).
- What it does: downloads, loads, tests and removes local models. Proof: `settings/ModelsSettings.tsx:225` to `:233`.
- Verdict: KEEP (actions). RENAME the tab "Local models".
- Unclear: yes for "BenchLM" and "Fit".

---

## Project (`/settings/projects`)

Purpose: name, icon, new-chat defaults, actions and removal for one project. Shows only when a project or folder is picked. Otherwise the page says "Choose a project to change its name, icon, folders and actions." (`settings/ProjectsSettings.tsx:44`).

Component: `settings/ProjectSettingsPanel.tsx`. A blue note at the top reads "Cannot find a setting? Keep this project chosen above. Then open any other settings page." (`ProjectSettingsPanel.tsx:497`). That note is the only hint that other tabs also show project overrides.

### Name

- Label and text: "Name": "The shared name for this project group in the sidebar and in the chat lists." (`settings/ProjectSettingsPanel.tsx:511`).
- Control: text, saved on blur or Enter.
- Default: folder name.
- Storage and scope: project record on each computer in the group (command `projectEnvironment.update`). Needs write permission on every folder in the group.
- What it does: renames the project everywhere it shows. Proof: `settings/ProjectSettingsPanel.tsx:514`.
- Verdict: KEEP.
- Unclear: no.

### Project icon

- Label and text: "Project icon". Helper shows the current icon (icon name and colour, monogram text, emoji, file path, or "Automatic"). Buttons "Choose icon" and "Choose file" (`settings/ProjectSettingsPanel.tsx:536` to `:575`).
- Control: two dialog buttons, plus a reset button.
- Default: automatic (favicon found in the folder).
- Storage and scope: project record, per folder in the group.
- What it does: sets how the project looks in the sidebar. Proof: `settings/ProjectSettingsPanel.tsx:560`.
- Verdict: MERGE the two buttons into one "Change icon" dialog with two tabs.
- Unclear: no.

### New chats: Model

- Label and text: "Model": project scope "Model for new chats in this project."; otherwise "Default model for new chats. A project can use a different one." Status "Automatic" when unset (`settings/ProjectDefaultsSettings.tsx:151` to `:163`).
- Control: model picker plus a reasoning-effort (traits) picker.
- Default: none ("Automatic").
- Storage and scope: server key `defaultModelSelection` (null by default, `settings.ts:1516`), project-scoped (`settings.ts:1282`).
- What it does: decides which model a new chat starts with. Proof: `apps/web/src/components/chat/DraftHeroHeadline.tsx:267`.
- Verdict: KEEP.
- Unclear: yes. "Automatic" does not say what the app picks.

### New chats: Reply style

- Label and text: "Reply style": "How the AI shapes replies in this project. A chat can change it from the composer." (project scope); "How the AI shapes replies. A project or a chat can use a different style." (`settings/ReplyStyleSettingsRow.tsx:60` to `:63`).
- Control: select. Options are the project's own styles from `.agents/reply-styles` plus the built-in "Leonidas" ("The default Leonidas replies.").
- Default: `leonidas` (`settings.ts:1492`).
- Storage and scope: server key `replyStyle`, project-scoped.
- What it does: picks the reply-shape preset for chats with no choice of their own. Proof: `apps/web/src/components/chat/ComposerReplyStyleControl.tsx:107`.
- Verdict: KEEP.
- Unclear: no.

### New chats: Folder

- Label and text: "Folder": "Where new chats in this project start." / "Where new chats start. A project can use a different one." Options "Main folder" and "New separate copy" (`settings/ProjectDefaultsSettings.tsx:222` to `:259`, `apps/web/src/components/BranchToolbar.logic.ts:108`).
- Control: select.
- Default: unset (null), which resolves to the repository file and then "Main folder".
- Storage and scope: `defaultThreadEnvMode`, project-scoped, null means inherit (`settings.ts:1634`).
- What it does: new chats run in the project folder or in a fresh git worktree. Proof: `apps/web/src/hooks/useHandleNewThread.ts:171`.
- Verdict: KEEP. The same row also shows on the Chats tab. Keep both bound to the same key.
- Unclear: no.

### Actions (list editor)

- Label and text: "Actions": "Commands that run in the main folder of this project or in a separate copy. You can add shortcuts." Extra rows: "Different actions on different computers", "Rename t3.json to leonidas.json", "leonidas.json is invalid" (`settings/ProjectActionsSettings.tsx:130` to `:236`).
- Control: list editor with add, edit, delete and import from `leonidas.json`. Each action has name, command, icon, run-on-copy-create, wait-for-setup, run-on-settle, keybinding, preview URL and auto-open preview.
- Default: empty list.
- Storage and scope: `defaultProjectScripts` (project-scoped, `settings.ts:1507`) and the older `projectScriptOverrides` map for older servers (`settings.ts:1510`). Can also come from `leonidas.json` in the repository.
- What it does: defines one-click commands (build, test, dev server) shown in chat. Proof: `apps/web/src/components/ChatView.tsx:4683`.
- Verdict: KEEP.
- Unclear: yes for "run on settle" and "wait for setup".

### Project folders (only with several folders)

- Label and text: section "Project folders". Each row shows the computer and folder path, with a "Remove" button.
- Control: buttons.
- Default: not applicable.
- Storage and scope: project records.
- What it does: removes one folder entry of the project on one computer, with its chats. Files stay. Proof: `settings/ProjectSettingsPanel.tsx:414`.
- Verdict: MERGE with the "Remove" row below.
- Unclear: no.

### Danger: Remove project or folder

- Label and text: "Remove folder", "Remove this project everywhere" or "Remove project", with text such as "Deletes the project entry and its chats. Your files stay as they are." (`settings/ProjectSettingsPanel.tsx:589` to `:606`).
- Control: destructive button.
- Default: not applicable.
- Storage and scope: deletes project records and their chats.
- What it does: removes the project from Leonidas. Proof: `settings/ProjectSettingsPanel.tsx:604`.
- Verdict: KEEP (action). RENAME the section "Remove".
- Unclear: no.

---

## Git (`/settings/source-control`)

Purpose: git defaults, background fetch, GitHub sign-in, other code host sign-ins, and how commit, branch and pull request text is written.

Component: `settings/SourceControlSettings.tsx`. The top section "Git defaults" comes from `ProjectDefaultsSettings category="source-control"`. Then discovery sections for the chosen computer. Then "Writing text".

### Automatically pull

- Label and text: "Automatically pull": "Keeps the default branch up to date when the folder has no changes or commits. A project can use a different setting." (`settings/ProjectDefaultsSettings.tsx:411` to `:416`).
- Control: switch.
- Default: off (`defaultAutoPull`, `settings.ts:1506`).
- Storage and scope: server key, project-scoped.
- What it does: the server pulls the default branch for clean folders on its fetch cycle. Proof: `apps/server/src/vcs/VcsStatusBroadcaster.ts:184`.
- Verdict: DEFAULT-ON. It only acts on a folder with no changes and no own commits, so the risk is low. A stale default branch costs users time.
- Unclear: yes. "Default branch" and "no changes or commits" need plain words.
- Phase 1 (2026-12-21): new default is on (was off).

### Remove AI credit lines when merging

- Label and text: "Remove AI credit lines when merging": "Remove the AI credit lines from GitHub merge and squash messages. People who helped stay listed. This includes auto-merge. It does not include merge queues, stack merges, or existing commits." (`settings/ProjectDefaultsSettings.tsx:440`).
- Control: switch.
- Default: off (`settings.ts:1684`).
- Storage and scope: server key `removeAgentCreditsOnMerge`, project-scoped.
- What it does: strips AI co-author trailers from merge messages. Proof: `apps/server/src/pullRequest/PullRequestService.ts:1882`.
- Verdict: KEEP off (a taste choice). RENAME "Remove AI co-author lines when merging".
- Unclear: yes. "Credit lines" is not a git word.

### Default merge method

- Label and text: "Default merge method": "Pull requests start with this method. Last selected uses the method you chose most recently on this device." Options: Last selected, Merge, Squash, Rebase (`settings/ProjectDefaultsSettings.tsx:466` to `:505`).
- Control: select.
- Default: Last selected (null, `settings.ts:1697`).
- Storage and scope: server key `pullRequestMergeMethod`, project-scoped. The "last selected" memory is client-only (`pullRequestMergeMethodOverrides`, left out of export at `settings/settingsTransfer.ts:10`).
- What it does: pre-selects the merge choice in the pull request panel.
- Verdict: KEEP.
- Unclear: no.

### Git fetch interval

- Label and text: "Git fetch interval": "Check the remote branches in the background. Set to 0 to stop automatic Git questions." Tooltip: the shared Background activity setting still decides whether the check can run (`settings/SourceControlSettings.tsx:351` to `:425`).
- Control: number field in seconds (step 5), reset button when changed.
- Default: 30 seconds (Balanced); 15 s Performance; 0 (off) Battery saver (`settings.ts:1187`, `packages/shared/src/backgroundActivitySettings.ts:27`, `:39`, `:51`).
- Storage and scope: server `backgroundActivity.overrides.automaticGitFetchInterval`, per computer. Shown only when Git is found on the computer.
- What it does: how often the server runs `git fetch` on tracked folders. Proof: `apps/server/src/serverSettings.ts:216`.
- Verdict: MERGE with the Maintenance "Background activity" dialog (same key, two homes).
- Unclear: yes. "Git questions" is odd wording.
- Phase 1 (2026-12-21): Removed. Standalone row gone. It stays in the Background activity dialog.

### Git and code host status rows (discovery)

- Label and text: section "Git" (or "Git . <computer>") listing tools found, and "Code hosts" listing GitHub, GitLab, Bitbucket, Azure DevOps, Forgejo and GitCafe with version, account and status dots. Empty state: "Connect a computer to see its version control tools and code hosting tools." Rescan button "Scan this computer again" (`settings/SourceControlSettings.tsx:547`, `:566`).
- Control: status rows, a disabled availability switch per tool (`:334`), a rescan icon button.
- Default: not applicable.
- Storage and scope: live discovery from the server. Nothing stored.
- What it does: shows what is installed and signed in. Proof: `settings/SourceControlSettings.tsx:520`.
- Verdict: KEEP (status). REMOVE the greyed switch, because it looks like a setting but is not.
- Unclear: yes. A greyed switch implies you can toggle availability.

### GitHub token (GitHub site, Token)

- Label and text: "A token saved here is used before GH_TOKEN and the gh login, so GitHub works without the GitHub CLI. Give the token read and write access to pull requests and contents." Fields "GitHub site" (placeholder is the default host) and "Token". Link "Create a token". Footer: "No token saved. Leonidas uses GH_TOKEN or the gh login." Buttons "Save" and "Remove" (`settings/GitHubTokenSettings.tsx:56` to `:130`).
- Control: text, secret text and buttons.
- Default: none.
- Storage and scope: `sourceControlHosts.github` (secret) in server settings, per computer.
- What it does: authenticates GitHub calls without `gh`. Proof: `packages/client-runtime/src/sourceControlClients.ts:40`.
- Verdict: KEEP. Consider a "Sign in with GitHub" button as the main path, with this as the advanced path.
- Unclear: yes. `GH_TOKEN` and `gh` are CLI names.

### GitHub accounts (use GitHub on host, account)

- Label and text: "Choose which gh login each GitHub site uses, or turn a site off." Per site: a switch ("Use GitHub on <host>") and, when several logins exist, a select "Account" ("Current gh account" or a named login). An eye button reveals names. Empty: "Sign in with gh auth login on the computer that runs Leonidas. Then scan again to choose accounts here." (`settings/GitHubAccountSettings.tsx:70` to `:140`).
- Control: switch and select.
- Default: enabled, current account.
- Storage and scope: `sourceControlHosts.github` host choices, per computer.
- What it does: pins which `gh` login the server uses. Proof: `settings/GitHubAccountSettings.tsx:117`.
- Verdict: KEEP.
- Unclear: yes. Only makes sense to people who use the `gh` CLI.

### Other code host sign-ins (Bitbucket, GitCafe)

- Label and text: one block per host, titled "<Host> sign-in" in search. Bitbucket fields: "Access token" ("Scoped to one repository, project, or workspace. Create it in that item's Bitbucket settings."), "Atlassian account email" ("With an API token instead of an access token."), "API token". GitCafe: "Token" ("A git.cafe token, used before CAFE_TOKEN and the cafe login, so GitCafe works without the CLI signed in."). GitLab, Forgejo and Azure DevOps show no fields (`packages/source-control-bitbucket/src/client/definition.ts:26`, `packages/source-control-gitcafe/src/client/definition.ts:21`).
- Control: password and text inputs, "Remove" button.
- Default: empty.
- Storage and scope: `sourceControlHosts.<kind>`, secrets, per computer.
- What it does: stores tokens the server uses for that host. Proof: `settings/SourceControlHostSettings.tsx:34`.
- Verdict: KEEP.
- Unclear: yes for the three Bitbucket token types.

### Branch naming for separate copies

- Label and text: "Branch naming for separate copies": "Choose how Leonidas names the branch of a new separate copy. It uses your first message." Status when Semantic: "The model picks a prefix that describes the work, for example feat/add-search, fix/login-timeout, or refactor/auth." (`settings/BranchNamingSettings.tsx:37` to `:46`).
- Control: select: "Static prefix", "Semantic prefix", "Custom instructions".
- Default: schema "static", but the shipped fresh default is "semantic" (team default, `packages/shared/src/serverSettings.ts:56`).
- Storage and scope: `branchNamingMode`, project-scoped (`settings.ts:1298`, `:1674`).
- What it does: decides if the branch name is a fixed prefix plus words, a model-picked type prefix, or fully model-written. Proof: `apps/server/src/orchestration-v2/ThreadLaunchService.ts:353`.
- Verdict: MERGE the three sub-rows into one group. Keep the select.
- Unclear: yes. "Static prefix" and "Semantic prefix" are jargon.

### Branch prefix (shows only in Static mode)

- Label and text: "Branch prefix": "For example, t3 or t3/ produces t3/add-search. Leave empty for no prefix." (`settings/BranchNamingSettings.tsx:86` to `:90`).
- Control: text.
- Default: `leonidas` (`settings.ts:1677`).
- Storage and scope: `branchNamePrefix`, project-scoped.
- What it does: prepended to new branch names in Static mode. Proof: `apps/server/src/orchestration-v2/ThreadLaunchService.ts:353`.
- Verdict: KEEP. Fix the example: it says `t3` while the shipped prefix is `leonidas`.
- Unclear: no.

### Branch naming instructions (shows only in Custom mode)

- Label and text: "Branch naming instructions": "Added to the instructions for naming. The model gives the full branch name. Leonidas adds no prefix or suffix." Placeholder "Use julius/ followed by the issue ID and a short description." (`settings/BranchNamingSettings.tsx:128` to `:152`).
- Control: textarea, 4 rows.
- Default: empty.
- Storage and scope: `branchNameInstructions`, project-scoped.
- What it does: free-text naming rule sent to the model.
- Verdict: KEEP.
- Unclear: no.

### Source control writing style

- Label and text: "Source control writing style". Options: "Follow the project style" ("In each project, matches the style of recent commit notes and pull request titles."), "Conventional Commits" ("Use Conventional Commit prefixes and keep pull request text short."), "Custom instructions" ("Use your instructions for commit notes and pull requests in every project.") (`settings/SourceControlWritingSettings.tsx:50` to `:65`).
- Control: select, plus a textarea for custom instructions and an "Apply instructions to all" button when computers differ.
- Default: "Follow the project style" (`settings.ts:1126`).
- Storage and scope: `sourceControlWritingStyle` (struct), project-scoped.
- What it does: steers the model that writes commit messages and pull request text. Proof: `apps/server/src/git/GitManager.ts:2323`.
- Verdict: RENAME "Commit and pull request style".
- Unclear: yes. "Source control" is not a user word.

### Follow pull request templates

- Label and text: "Follow pull request templates": "Use the template of the project for pull request descriptions when it has one." (`settings/SourceControlWritingSettings.tsx:304`).
- Control: switch.
- Default: on (`settings.ts:1151`).
- Storage and scope: `sourceControlWritingStyle.followChangeRequestTemplates`, project-scoped.
- What it does: reads the repository's pull request template and fills it. Proof: `apps/server/src/git/GitManager.ts:2323`.
- Verdict: KEEP on.
- Unclear: no.

### Model for source control text

- Label and text: "Model for source control text": "Model for source control text and for branch or bookmark names. When off, Leonidas uses the model for writing text of the computer." Switch "Use a separate model for source control text" plus a model picker (`settings/SourceControlWritingSettings.tsx:340` to `:433`).
- Control: switch plus model picker.
- Default: off (null).
- Storage and scope: `sourceControlWriterModelSelection`, project-scoped, nullable.
- What it does: picks a cheaper or faster model for commit, branch and pull request text. Falls back to `textGenerationModelSelection`. Proof: `packages/shared/src/serverSettings.ts:215`.
- Verdict: MERGE with the "Model for writing text" row on General (one text-writing model, with an override here).
- Unclear: yes. "The model for writing text of the computer" reads badly.

### Review guides (beta)

- Label and text: "Review guides (beta)": "Adds a Guide tab to pull requests: an agent writes a tour of the change, stop by stop, with the calls a maintainer should make." (`settings/SourceControlWritingSettings.tsx:445`).
- Control: switch.
- Default: off (`settings.ts:1691`).
- Storage and scope: `reviewGuidesEnabled`, server settings, per computer. Not in the project list.
- What it does: turns on a Guide tab in the pull request panel. Proof: `apps/server/src/pullRequest/PullRequestReviewGuideService.ts:444`.
- Verdict: DEFAULT-ON once it leaves beta. It costs tokens when opened, so keep off until then.
- Unclear: no.

### Review guide model

- Label and text: "Review guide model": "Model that reads a pull request to write its review guide. It reads the change itself over many steps, so a stronger model helps. Off uses the source control writer model." Switch "Use a separate review guide model" plus a picker (`settings/SourceControlWritingSettings.tsx:462`).
- Control: switch plus model picker. Shows only when review guides are on.
- Default: off (null).
- Storage and scope: `reviewGuideModelSelection`, project-scoped.
- What it does: chooses the model for guides.
- Verdict: KEEP.
- Unclear: no.

### Review guide instructions

- Label and text: "Review guide instructions": "Your preferences for review guides: what to show first, dwell on, or skip. The guide's format and coverage stay the same." Placeholder "Show service interfaces before implementations. Skip test files unless they change behavior. Keep summaries to two sentences." (`settings/SourceControlWritingSettings.tsx:565` to `:590`).
- Control: textarea.
- Default: empty.
- Storage and scope: `reviewGuideInstructions`, project-scoped.
- What it does: added to the guide prompt. Proof: `apps/server/src/pullRequest/PullRequestReviewGuideService.ts:400`.
- Verdict: KEEP.
- Unclear: no.

---

## Separate copies (`/settings/worktrees`)

Purpose: how git worktrees ("separate copies" of a project) are created and cleaned up.

Components: `settings/SettingsPanels.tsx` (page `worktrees`) and `settings/StorageSettings.tsx` (`StorageSections view="worktrees"`). If any chosen computer is too old, the page shows "Update Leonidas on the chosen computers to use storage cleanup, or choose a computer that supports it." (`StorageSettings.tsx:493`).

### Start from origin

- Label and text: search title "Start from origin", control label "Start new separate copies from origin by default". Helper: "Makes the separate copy from the newest matching branch on origin, not from your local branch." (`settings/SettingsPanels.tsx:4004`).
- Control: switch.
- Default: on (`settings.ts:1635`).
- Storage and scope: `newWorktreesStartFromOrigin`, project-scoped.
- What it does: a new copy is cut from `origin/<branch>` after a fetch, so it is not stale. Proof: `apps/web/src/components/ChatView.tsx:10507`.
- Verdict: KEEP on. RENAME "Start from the latest remote branch".
- Unclear: yes. "origin" is git jargon.

### Separate copy location

- Label and text: "Separate copy location": "Folder where Leonidas makes new separate copies. It can be on any drive, for example D:\worktrees or ~/worktrees. Existing separate copies stay where they are. Leave empty to use the home folder of Leonidas." Placeholder "Default" or "Mixed" (`settings/StorageSettings.tsx:71`).
- Control: text, saved on blur. Hidden in project scope and on computers without the capability.
- Default: empty (app default folder).
- Storage and scope: `worktreesDirectory`, server settings, per computer. It is not a project key (`settings.ts:1480`).
- What it does: where new git worktrees are created. Old locations stay tracked in `previousWorktreesDirectories`. Proof: `apps/server/src/git/GitManager.ts:781`.
- Verdict: KEEP.
- Unclear: no.

### Automatic cleanup of separate copies (project scope only)

- Label and text: "Automatic cleanup of separate copies": "Keep the separate copies of this project until you delete them." / "Use these rules for this project." / "Use the cleanup settings of each computer." (`settings/StorageSettings.tsx:465` to `:475`).
- Control: select: Inherit, Off, Custom.
- Default: Inherit.
- Storage and scope: `worktreeCleanup` project override (null, `{mode:"off"}`, or `{mode:"custom", rules}`), project-scoped (`settings.ts:1272`).
- What it does: lets one project opt out of, or replace, the computer's cleanup rules. Proof: `settings/StorageSettings.tsx:484`.
- Verdict: KEEP.
- Unclear: no.

### Delete separate copies with deleted chats

- Label and text: "Delete separate copies with deleted chats": "Remove unused separate copies when active or archived chats are deleted. Separate copies that have changes stay." (`settings/StorageSettings.tsx:515`).
- Control: switch.
- Default: off (`settings.ts:1435`).
- Storage and scope: `storageCleanup.worktreeOnDelete` (computer) or project `worktreeCleanup.rules`.
- What it does: when a chat is deleted, its copy is removed if clean. Proof: `apps/server/src/storageCleanup.ts:459`.
- Verdict: DEFAULT-ON. Orphan copies are the main disk leak, and copies with changes are protected.
- Unclear: no.

### Delete inactive separate copies

- Label and text: "Delete inactive separate copies": "Remove separate copies when their chats have had no activity for this many days. Branches and chat history stay." (`settings/StorageSettings.tsx:530`).
- Control: switch plus a days number (1 to 3650, `StorageSettings.tsx:130`). Turning the switch on sets 8 days (`StorageSettings.tsx:163`).
- Default: schema off (null). Shipped fresh default 14 days (team default, `packages/shared/src/serverSettings.ts:57`).
- Storage and scope: `storageCleanup.worktreeAfterDays` (computer) or project rules.
- What it does: age-based removal of copies. Proof: `apps/server/src/storageCleanup.ts:486`.
- Verdict: DEFAULT-CHANGE. Make the on-value 14 to match the shipped default (today the switch turns on at 8).
- Unclear: no.
- Phase 1 (2026-12-21): the switch turns on at the shipped 14 days, not 8. It stays off by default.

### Delete merged separate copies

- Label and text: "Delete merged separate copies": "Remove separate copies when their pull request is merged and the default branch has all their commits." (`settings/StorageSettings.tsx:547`).
- Control: switch.
- Default: off (`settings.ts:1434`).
- Storage and scope: `storageCleanup.worktreeOnMerge` (computer) or project rules.
- What it does: removes a copy after its pull request merges. Proof: `apps/server/src/storageCleanup.ts:521`.
- Verdict: DEFAULT-ON. Safe by its own wording: it needs the merge and all commits present.
- Unclear: no.

### Delete unchanged separate copies

- Label and text: "Delete unchanged separate copies": "Remove separate copies that have no commits that the default branch does not have." (`settings/StorageSettings.tsx:561`).
- Control: switch.
- Default: off (`settings.ts:1436`).
- Storage and scope: `storageCleanup.worktreeUnchanged` (computer) or project rules.
- What it does: removes empty copies. Proof: `apps/server/src/storageCleanup.ts:492`.
- Verdict: MERGE with "Delete merged separate copies" into one "Delete finished separate copies". Both mean "the work is already on the main branch".
- Unclear: yes. "No commits that the default branch does not have" is hard to read.

### Keep separate copies that have changes

- Label and text: "Keep separate copies that have changes". Select list: "Any local files", "Uncommitted changes", "Edited tracked files". Helper changes with the choice: "Includes ignored files, except node_modules." / "Deletes untracked and ignored files, including .env." / "Keeps edits and untracked files. Deletes ignored files, including .env." (`settings/StorageSettings.tsx:573` to `:615`).
- Control: select.
- Default: "Any local files" (`WorktreeKeepWhen` in `settings.ts`). It was "Uncommitted changes" until 2026-12-26.
- Storage and scope: `storageCleanup.worktreeKeepWhen` (computer) or project rules.
- What it does: defines what counts as "has changes", and so what cleanup may delete. Proof: `apps/server/src/storageCleanup.ts:346`.
- Verdict: RENAME "What protects a separate copy from cleanup". Also fix a label mismatch: the closed select says "Any files on this computer" (`StorageSettings.tsx:170`) while the list says "Any local files".
- Unclear: yes. The `.env` deletion warning is the real risk and sits in small text.

---

## Computers (`/settings/environments`)

Purpose: this computer, other computers Leonidas can use, and sharing work between them. Component: `settings/ConnectionsSettings.tsx` with `view="environments"`.

### This computer: section and icon menu

- Label and text: the section is titled with the computer name or "This computer". An ellipsis menu "Show more options for this computer" holds "Icon" with options from `ENVIRONMENT_MACHINE_KIND_LABELS` (`settings/ConnectionsSettings.tsx:3658` to `:3700`, `settings/EnvironmentIconPicker.tsx:39`).
- Control: radio menu.
- Default: detected machine kind.
- Storage and scope: server key `environmentIcon` (null means detected, `settings.ts:1627`), per computer. Needs settings-write permission.
- What it does: the icon shown for this computer in lists. Proof: `settings/EnvironmentIconPicker.tsx:78`.
- Verdict: KEEP.
- Unclear: no.

### This computer: run AI work here (switch)

- Label and text: "This computer". On: "Run AI work on this computer. Turn this off to use Leonidas only with other computers." Off: "Turned off. AI work runs only on other computers." A confirm dialog follows (`settings/LocalEnvironmentSetting.tsx:44` to `:58`).
- Control: switch with confirm. Desktop only.
- Default: on.
- Storage and scope: desktop app preference read at process start (`isLocalEnvironmentDisabled`). It needs an app restart. It is not in server or client settings.
- What it does: stops the local backend from starting, so the app is a thin client. Proof: `apps/web/src/components/chat/ChatComposer.tsx:5475`.
- Verdict: MOVE to Maintenance or to Sharing and access under "Advanced". It is a rare, risky switch beside a harmless icon.
- Unclear: yes. "This computer" as a switch label says nothing.

### Version (this computer)

- Label and text: "Version" with the server version and address, an "Update to <version>" or "Check for updates" button, or "Up to date" (`settings/ConnectionsSettings.tsx:3713` to `:3770`).
- Control: status and button.
- Default: not applicable.
- Storage and scope: server action on this computer. Shows only when you can manage the local backend.
- What it does: updates the Leonidas server to match the app. It closes and reopens the app. Running chats may stop (confirm text at `ConnectionsSettings.tsx:3763`).
- Verdict: MERGE with About, Version (two version rows).
- Unclear: no.

### Permissions (fold)

- Label and text: "Permissions": "These permissions apply to the connection of this device." Each scope shows "Allowed" or "Not allowed". Not connected: "Permissions not checked. Connect to this computer to see your permissions." (`settings/SessionPermissions.tsx:19` to `:36`).
- Control: read-only list.
- Default: not applicable.
- Storage and scope: reads the current session grants.
- What it does: shows what this device may do on the computer.
- Verdict: KEEP (status).
- Unclear: no.
- Phase 1 (2026-12-21): new chats start on Auto in a settings file the server creates new. A saved file without the key keeps Full access.

### Computers list and "Add computer"

- Label and text: section "Computers" with "Add computer". Dialog "Add computer": "Connect another computer to this one." Modes: "Remote link" ("Enter the address of the computer and its connect code.") and "SSH" ("Use your SSH settings to connect to the computer.", desktop only). Row menu: add a way to connect, copy tools link ("Copies the link for tools. These use MCP servers."), copy trace ID, remove. Row switch "Turn on/off <computer>" (`settings/ConnectionsSettings.tsx:4161` to `:4250`, `:1790`).
- Control: dialog with text fields, per-row switch and menu.
- Default: no saved computers.
- Storage and scope: saved environments in client storage (this device) and, with the cloud link, cloud-listed computers. A computer saved here is not known to the other computers.
- What it does: registers other servers this app may start chats on. Proof: `settings/ConnectionsSettings.tsx:4235`.
- Verdict: KEEP.
- Unclear: yes for "tools link" and "trace ID", which are developer words.

### Share work between computers automatically (load balancing)

- Label and text: search title "Load balancing", switch label "Share work between computers automatically". Text: "New threads in shared projects start on the machine with the most free CPU and memory, based on the preference of each computer." Per computer select: Prefer, Normal, Less often, Manual only. A summary line lists non-Normal picks (`settings/LoadBalancingSettings.tsx:60` to `:121`).
- Control: switch plus per-computer select. Shows only with two or more computers.
- Default: off. Weights default to Normal (50) (`settings.ts:459`).
- Storage and scope: client settings `loadBalancingEnabled` and `loadBalancingWeights`, this device only (left out of export, `settings/settingsTransfer.ts:16`).
- What it does: picks the computer for a new chat in a project that exists on several computers. Proof: `apps/web/src/components/ChatView.tsx:2432`.
- Verdict: RENAME the search title to "Share work between computers" so the row has one name. KEEP off.
- Unclear: yes. "Manual only" hides that weight 0 means "never auto-pick".

---

## Sharing and access (`/settings/access`)

Purpose: who and what can connect to this computer, and how. Component: `settings/ConnectionsSettings.tsx` with `view="access"`. Most rows need the desktop app and local backend management.

### Network access

- Label and text: "Network access". On: "Reachable at <url>" or "Open to all networks." Off: "Only this computer can connect." Unmanaged: "This connection cannot see or change network access." Tooltip on the switch: "A change to network access restarts Leonidas. Make this change where Leonidas starts." (`settings/ConnectionsSettings.tsx:3588` to `:3650`).
- Control: switch. Desktop with local backend only.
- Default: off (this computer only).
- Storage and scope: desktop server exposure state, per computer. Restarts the server.
- What it does: binds the server to all network interfaces so other devices can connect. Proof: `settings/ConnectionsSettings.tsx:3600`.
- Verdict: RENAME "Let other devices on my network connect". KEEP.
- Unclear: yes. The security effect is not stated.

### Reachable addresses (endpoint rows)

- Label and text: rows of advertised addresses with copy and share hints, and an expander for hidden ones (`settings/ConnectionsSettings.tsx:1403`, `renderEndpointRows`).
- Control: list with copy buttons and a default marker.
- Default: first available address.
- Storage and scope: the default-address choice (`endpointDefaultPreferenceKey`, `ConnectionsSettings.tsx:493`) is kept on this device. Exact storage not checked.
- What it does: shows the links others use to connect, and which one goes into connect links.
- Verdict: KEEP.
- Unclear: yes. The default-address marker is not labelled.

### Tailscale HTTPS

- Label and text: "Tailscale HTTPS". On: shows the HTTPS URL. Off: "Use Tailscale Serve to open this computer through a MagicDNS HTTPS link." Without Tailscale: "Start Tailscale first. Then set up HTTPS access through MagicDNS." (`settings/ConnectionsSettings.tsx:3535` to `:3560`).
- Control: switch with a setup dialog. Desktop and local backend only.
- Default: off.
- Storage and scope: runs `tailscale serve` on the computer. State is read from the Tailscale endpoint, not stored in settings.
- What it does: publishes the server on a Tailscale HTTPS name. Proof: `settings/ConnectionsSettings.tsx:3547`.
- Verdict: KEEP.
- Unclear: yes. MagicDNS needs a plain-words line.

### WSL (and "WSL only")

- Label and text: "WSL": "Run the chosen WSL distro next to Windows. Your projects stay where they are now." Select: Off, Default distro, or a distro name. Sub-row "WSL only": "Run only WSL. Leonidas restarts when you change this." Recovery text: "WSL is unavailable, so Windows is running instead. Turn WSL off to remove this setting." (`settings/ConnectionsSettings.tsx:3399` to `:3525`).
- Control: select and switch. Desktop, Windows only, and only if WSL exists.
- Default: Off.
- Storage and scope: desktop app preference (`setWslDistro`, `setWslOnly`), per machine.
- What it does: starts a second Leonidas backend inside WSL. Both changes restart the app.
- Verdict: MOVE to the Computers tab. It adds a backend, like adding a computer.
- Unclear: yes. "WSL only" needs a one-line "no Windows backend" note.

### Remote access

- Label and text: title "Remote access" with the hint "Uses the T3 Connect service." Text: "Let your other devices reach this computer." / "Your other devices can reach this computer." (`settings/ConnectionsSettings.tsx:1935` to `:1960`).
- Control: switch. Needs the desktop app, a cloud sign-in and relay-write permission. Disabled reasons: "Sign in to manage remote access for this computer." / "You do not have permission to manage remote access."
- Default: off.
- Storage and scope: cloud link state, per computer, through `reconcileCloudState`.
- What it does: opens a managed tunnel so your devices can reach the computer from anywhere. Proof: `settings/ConnectionsSettings.tsx:1855`.
- Verdict: RENAME the hint to drop the upstream name "T3 Connect". KEEP.
- Unclear: yes. The hint names a product the user does not know.

### Send AI activity to your phone

- Label and text: "Send AI activity to your phone": "Send AI activity to phone notifications and Live Activities. Does not need remote access." (`settings/ConnectionsSettings.tsx:1963` to `:1968`).
- Control: switch. Needs a cloud sign-in and permission.
- Default: off.
- Storage and scope: cloud link preference, per computer.
- What it does: publishes chat progress to the cloud so the phone app can show notifications. Proof: `settings/ConnectionsSettings.tsx:1884`.
- Verdict: DEFAULT-ON for signed-in users who have the phone app. Otherwise KEEP.
- Unclear: no.

### Keep webhook requests while offline

- Label and text: "Keep webhook requests while offline": "Keep webhook requests for up to 24 hours while this computer is offline. Then send them. When this is off, remote access only passes requests on and keeps nothing." Shows only when remote access is on (`settings/ConnectionsSettings.tsx:1982` to `:1995`).
- Control: switch.
- Default: off.
- Storage and scope: cloud link preference `holdWebhooksWhileOffline`.
- What it does: the relay queues scheduled-task webhooks for 24 hours. The 24 hours is fixed.
- Verdict: MOVE next to Scheduled tasks, where webhooks are set up.
- Unclear: yes. "Webhook requests" means nothing to most users.

### Devices that can connect (fold)

- Label and text: section "Devices that can connect" with a summary line. Actions: "Create connect link" dialog (name placeholder "e.g. Living room iPad", permission checkboxes), "Remove other devices", per-device revoke (`settings/ConnectionsSettings.tsx:3817`, `:1034` to `:1200`).
- Control: list, dialog with a name field and permission checkboxes.
- Default: no extra devices.
- Storage and scope: server auth store (pairing links, client sessions) on this computer. Needs access-read or access-write permission.
- What it does: invites and revokes devices. Permission choices come from `AUTH_SCOPE_OPTIONS`, for example "View this computer", "Run tasks", "Change settings", "Manage AI services", "Read files" (`packages/shared/src/authScopeOptions.ts:28`).
- Verdict: KEEP.
- Unclear: no.

### GitHub sharing (routing)

- Label and text: "GitHub sharing": "Computers you trust here can read pull request data through the GitHub access of each other. Turn this on for both computers. "Read and change" can use more permissions than the computer that owns them. This applies only to this device." Per computer select: Off, Read pull requests, Read and change (`settings/GitHubRoutingSettings.tsx:61` to `:115`).
- Control: select per computer. Shows with two or more computers.
- Default: Off.
- Storage and scope: environment catalog entry (this device only).
- What it does: lets one computer ask another for GitHub data when it is not signed in. Proof: `settings/GitHubRoutingSettings.tsx:94`.
- Verdict: MOVE to the Computers tab (it is about pairs of computers), or MERGE with the GitHub block on Git.
- Unclear: yes.

---

## Task limits (`/settings/limits`)

Purpose: caps on open tasks per project, AIOS rule limits, and the voice throttle. Component: `settings/LimitsSettings.tsx`. It reads the primary computer and the active AIOS workspace, not the scope picker.

### Open tasks per project: Inbox

- Label and text: "Inbox": "Tasks with no project. This limit is fixed at 30." (`settings/LimitsSettings.tsx:56`).
- Control: none (text).
- Default: 30, fixed.
- Storage and scope: hardcoded on the server (`apps/server/src/taskBoard/TaskBoardService.ts:2783`).
- What it does: caps how many open tasks may sit unassigned.
- Verdict: MERGE into the project rows by making it editable, or KEEP as a note.
- Unclear: no.

### Open tasks per project: one row per project (Limit, Warn at)

- Label and text: each row shows the project name and "<n> open". Fields "Limit" and "Warn at", note "Press Enter or leave a field to save.", button "Reset to default". An empty list says "No projects yet: Projects with tasks show up here." (`settings/LimitsSettings.tsx:57` to `:87`, `apps/web/src/components/taskBoard/CapEditor.tsx`).
- Control: two number fields (saved on commit) and a reset button.
- Default: limit 50, warn 30 (`apps/web/src/components/taskBoard/capEditor.logic.ts:2`, `:4`). Maximum 9999 (`capEditor.logic.ts:6`).
- Storage and scope: written into each project's `project.md` inside the AIOS workspace (`TaskBoardService.ts:2795`), per project. Not in settings.json.
- What it does: the task board refuses or warns at these counts. Proof: `apps/server/src/taskBoard/TaskBoardService.ts:2777`.
- Verdict: RENAME "Limit" to "Stop adding at" and "Warn at" to "Warn me at".
- Unclear: yes. "Limit" does not say what happens at the limit.

### AIOS rules (one row per limit)

- Label and text: rows come from the file `standards/limits.json` in the AIOS folder. Each has its own label from the file, a unit as helper text, a number field and "Reset to default". Loading and error rows: "Loading AIOS rules", "Could not load AIOS rules", "No AIOS rules" (`settings/LimitsSettings.tsx:88` to `:125`, `settings/AiosLimitEditor.tsx`). The section title is "Voice" when no AIOS folder is found.
- Control: number (whole numbers within a min and max given by the file). Thread limits must stay in order: review, handoff, hard (`apps/server/src/taskBoard/aiosLimits.ts:53`).
- Default: from the file (`default` field).
- Storage and scope: `standards/limits.json` in the AIOS workspace root (`TaskBoardService.ts:2734`).
- What it does: edits the AIOS rule file that agents read (for example turns before review or handoff).
- Verdict: KEEP.
- Unclear: yes. Not confirmed: the real label text, because it lives in the user's file.

### Voice throttle per source

- Label and text: "Voice throttle per source": "Seconds. Zero turns the throttle off." If voice is down: "Voice is unavailable." (`settings/LimitsSettings.tsx:112` to `:123`).
- Control: number input in seconds (0 to 86400) and "Reset to default".
- Default: 600 seconds (`apps/server/src/taskBoard/voiceLimit.ts:2`).
- Storage and scope: not in Leonidas settings. It is saved to a local voice service at `http://127.0.0.1:8765/config` as `speak_rate_limit_seconds` (`voiceLimit.ts:1`, `:29`).
- What it does: the minimum gap between spoken messages from the same source.
- Verdict: MOVE to the Voice section in General. It is unrelated to task limits.
- Unclear: yes. "Per source" is not defined.

---

## Maintenance (`/settings/maintenance`)

Purpose: backup, cache notices, AI service update checks, background work, and disk cleanup. Components: `settings/SettingsPanels.tsx` (page `maintenance`) and `settings/StorageSettings.tsx`. The "Artifacts and logs" and "Cleanup" parts hide when a project is picked, because they are per computer (`StorageSettings.tsx:461`).

### Export and import settings

- Label and text: "Export and import settings": "Save the settings of this device to a file, or load a file from another computer. The file never has accounts, tokens or folder paths." Buttons "Export" and "Import". Error toast "Not a settings file" (`settings/SettingsBackupSettings.tsx:50`).
- Control: two buttons (file save and file picker).
- Default: not applicable.
- Storage and scope: client settings only (this device). Ten per-machine keys are skipped: browser profiles, default browser profile, onboarding date, favourites, model preferences, merge-method memory, sidebar grouping, dismissed update notices, load balancing on and weights (`settings/settingsTransfer.ts:6`). File name `leonidas-code-settings.json`.
- What it does: exports and re-applies the device preferences. Server settings (every row marked "server" in this file) are not included.
- Verdict: RENAME "Back up this device's settings". The label does not say server-side settings are not covered.
- Unclear: yes. People expect it to cover everything.

### Cache warnings and expiry notices (six switches)

- Label and text: six rows with the same helper "Applies across chats on this device. Cache status stays visible.": "Model cache warnings", "Connection cache warnings", "Effort and options cache notices", "History cache warnings", "Cache expiry notices", "Cache reuse drop notices" (`settings/CacheSettings.tsx:8` to `:36`).
- Control: switch each (on means not muted).
- Default: all on (`cacheMutedWarnings` is empty, `settings.ts:585`).
- Storage and scope: client setting `cacheMutedWarnings`, this device only.
- What it does: shows or hides the warning in chat when a change would lose the prompt cache (extra cost). Proof: `apps/web/src/components/chat/CacheAwareness.tsx:54`.
- Verdict: MERGE the six switches into one "Cache warnings" group (one switch plus "Customize").
- Unclear: yes. Normal users do not know what a prompt cache is.
- Phase 1 (2026-12-21): replaced by one 'Cache warnings' switch. On means no kind is muted.

### Pause cache expiry notices

- Label and text: "Pause cache expiry notices": "Other cache warnings stay active." A select with "Resume notices", "Pause for 1 hour", "Pause for 4 hours", "Pause until app restart", and a button "Don't remind again" (`settings/CacheSettings.tsx:37`, `apps/web/src/components/chat/CacheAwareness.tsx:83` to `:126`).
- Control: select and button.
- Default: not paused (`cacheNoticesSnoozedUntil` is 0, `settings.ts:588`).
- Storage and scope: client setting plus a session flag.
- What it does: a temporary mute of the expiry reminder. "Don't remind again" adds "expiry" to the muted list, the same as the "Cache expiry notices" switch.
- Verdict: MERGE with "Cache expiry notices" above (same key twice).
- Unclear: no.
- Phase 1 (2026-12-21): Removed. The in-chat controls stay. The key `cacheNoticesSnoozedUntil` stays because they use it.

### AI service update checks

- Label and text: title "AI service update checks" (control label "Check AI service versions"): "Check if a newer version of an installed AI service program is available." (`settings/SettingsPanels.tsx:4057`).
- Control: switch.
- Default: on (`settings.ts:1495`).
- Storage and scope: `enableProviderUpdateChecks`, server settings, per computer (not project-scoped).
- What it does: when off, the server skips the version lookup and the model manifest refresh. Proof: `apps/server/src/provider/ModelManifest.ts:274`.
- Verdict: REMOVE (hardcode on). It is read-only network traffic, and off hides update and new-model news. If an offline mode is wanted, fold it into Background activity.
- Unclear: no.
- Phase 1 (2026-12-21): Removed. Always on. The key stays in the schema because provider packages read it. The server sets it to true on load.

### Continue chats after restarts

- Label and text: "Continue chats after restarts": "Continue stopped chats by themselves after an update, a crash, or a restart of the chosen computers." Status "All chosen computers must support this." Inside a folded "Advanced" block (`settings/SettingsPanels.tsx:4091` to `:4100`).
- Control: switch.
- Default: on (schema and team default).
- Storage and scope: `continueThreadsAfterServerUpdate`, a project-scoped key (`settings.ts:1305`), per computer.
- What it does: after a restart the server resumes chats that were running. Proof: `apps/server/src/orchestration-v2/RestartContinuation.ts:203`.
- Verdict: REMOVE (hardcode on). Off means a restart silently kills a running task. The fork's own comment says so (`packages/shared/src/serverSettings.ts:38`).
- Unclear: no.
- Phase 1 (2026-12-21): Removed. Always on. The key stays in the schema because restart recovery reads it. The server sets it to true on load.

### Background activity (profile) and the Advanced dialog

- Label and text: "Background activity". Tooltip: "This shared policy decides if background work can run. This includes Git checks and AI service checks. It decides when the time for each check comes." Profile helper text: Balanced "Pauses background checks when you are away, the computer is locked, or it is in low power mode."; Performance "Lets background checks run while any device is connected."; Battery saver "Also pauses background checks when a computer or device runs on battery."; Advanced "Uses your own times." (`settings/SettingsPanels.tsx:285` to `:305`).
- Control: select (Balanced, Performance, Battery saver, Advanced (one computer)). Advanced opens a dialog "Background Activity" with: Shared policy select; Git fetch interval (seconds; "Check the remote branches in the background."); Provider health interval ("Check which AI services are available, their versions, sign-in, and models."); Host power monitor ("Check the power state of the computer while devices are in use."); Idle host monitor ("Check the power state of the computer while no device is in use."); four pause switches: "Pause when the computer is locked", "Pause when the computer is in low power mode", "Pause when the device is in low power mode", "Pause on battery" (`SettingsPanels.tsx:316`, dialog at `:1128` to `:1400`).
- Default: Balanced (`settings.ts:1196`).
- Presets (`packages/shared/src/backgroundActivitySettings.ts:26` to `:57`): Performance git 15 s, provider 60 s, power 30 s active and 120 s idle, pause only when locked. Balanced git 30 s, provider 300 s, power 30 s and 300 s, pause when locked and on both low-power states. Battery saver git off, provider 900 s, power 60 s and 600 s, pause on all four.
- Storage and scope: `backgroundActivity` object (profile, baseProfile, overrides), server settings, per computer. Advanced needs exactly one computer picked.
- What it does: the server's power and idle policy for periodic work. Proof: `apps/server/src/background/BackgroundPolicy.ts`.
- Verdict: KEEP the profile select. REMOVE the Advanced dialog's power-monitor intervals (no user needs to tune a power poll). RENAME the row "Background work and battery".
- Unclear: yes. "Host power monitor" and "Idle host monitor" are engineer words.

### Delete old browser artifacts

- Label and text: "Delete old browser artifacts": "Delete saved browser captures after this many days. Old capture links stop working." (`settings/StorageSettings.tsx:629`).
- Control: switch plus days (1 to 3650). Turning on sets 8 days.
- Default: schema off. Shipped fresh default 14 days.
- Storage and scope: `storageCleanup.browserArtifactsAfterDays`, per computer.
- What it does: server cleanup removes old capture files. Proof: `apps/server/src/storageCleanup.ts:732`.
- Verdict: DEFAULT-CHANGE. Make the on-value 14 (the switch says 8).
- Unclear: no.
- Phase 1 (2026-12-21): the switch turns on at the shipped 14 days, not 8.

### Delete old log files

- Label and text: "Delete old log files": "Delete old log files after this many days. The current logs stay." (`settings/StorageSettings.tsx:640`).
- Control: switch plus days.
- Default: schema off. Shipped fresh default 30 days.
- Storage and scope: `storageCleanup.logsAfterDays`, per computer.
- What it does: removes rotated logs. Proof: `apps/server/src/storageCleanup.ts:738`.
- Verdict: MERGE with "Delete old browser artifacts" into one "Delete old files" group.
- Unclear: no.
- Phase 1 (2026-12-21): the switch turns on at the shipped 30 days, not 8.

### Delete now

- Label and text: "Delete now". Helper shows the last run: "Last run <time>. <size> recovered." / "Cleanup has not run yet. Click Delete now to run it." / "Turn on a cleanup rule to use this." A fold "Last run" lists results (`settings/StorageSettings.tsx:300` to `:430`).
- Control: button.
- Default: not applicable.
- Storage and scope: runs the cleanup on every chosen computer that allows it. The server stores the report.
- What it does: runs all cleanup rules once now. Proof: `settings/StorageSettings.tsx:350` (`runStorageCleanup`).
- Verdict: KEEP (action).
- Unclear: no.

---

## Labs (`/settings/labs`)

Purpose: switches for old or experimental features. A folded section "Legacy features" holds one row (`settings/SettingsPanels.tsx:2521`).

### Plan mode (legacy)

- Label and text: "Plan mode (legacy)": "Bring back Build/Plan, /plan, /default, and Shift+Tab. When off, Leonidas uses build mode." (`settings/SettingsPanels.tsx:2550`).
- Control: switch.
- Default: off (`settings.ts:579`).
- Storage and scope: client setting `planModeEnabled`, this device only.
- What it does: shows the Build/Plan toggle and slash commands in the composer. Proof: `apps/web/src/components/chat/ChatComposer.tsx:1255`.
- Verdict: KEEP off. The page is otherwise empty: MERGE the row into the Message box tab and REMOVE the Labs tab if no other lab appears.
- Unclear: yes. "Build/Plan" is not defined for newcomers.

---

- Phase 1 (2026-12-21): Removed. Hardcoded off. Key `planModeEnabled` deleted. The Labs page now says nothing is there yet.

## About (`/settings/about`)

Purpose: version, updates and legal links. Component: `settings/SettingsPanels.tsx` (page `about`). Desktop and hosted builds show the full update block. A plain browser shows only the version line.

### Your AI, your files

- Label and text: title "Your AI, your files" with the product line `OWN_YOUR_BRAIN_LINE` (`settings/SettingsPanels.tsx:4220`).
- Control: none.
- Default: not applicable.
- Storage and scope: text.
- What it does: a statement, not a setting.
- Verdict: KEEP (status).
- Unclear: no.

### Update history

- Label and text: "Update history": "See what changed in every version." The button also says "Update history" (`settings/SettingsPanels.tsx:4222`, `apps/web/src/components/desktop/ReleaseHistoryButton.tsx`).
- Control: button (opens a dialog).
- Default: not applicable.
- Storage and scope: none.
- What it does: opens the release notes dialog.
- Verdict: MERGE with "What is new" below.
- Unclear: no. (The button repeats the row title.)

### Version

- Label and text: "Version <label>", plus "local build <sha>" when a staged build runs. Helper: "This is the current version of Leonidas." or "Up to date. Last checked <time>." or "Update available." Button: "Check for updates", "Checking...", "Up to date", "Download" or "Install" (`settings/SettingsPanels.tsx:338`, `:540` to `:560`).
- Control: button.
- Default: not applicable.
- Storage and scope: desktop update state (desktop bridge), or none.
- What it does: checks, downloads or installs a desktop update, with a confirm before install. Proof: `settings/SettingsPanels.tsx:416` to `:460`.
- Verdict: KEEP (action).
- Unclear: no.

### Release batch (dev only)

- Label and text: "Release batch": "<n> commits waiting. <message>" with a running or paused badge and buttons "Pause" or "Resume", "Ship now" or "Confirm ship" (`settings/ReleaseBatchRow.tsx:49`).
- Control: buttons. Shows only for a staged local build with the desktop release bridge.
- Default: not applicable.
- Storage and scope: desktop release controller.
- What it does: pauses or forces the update batch of this machine.
- Verdict: MOVE out of user settings (a developer tool), or hide behind a developer flag.
- Unclear: yes.
- Phase 1 (2026-12-21): kept. It already shows only when a local hot-apply build runs.

### What is new

- Label and text: "What is new": "Read the latest update notes. Open a guided chat for any change." Button "Preview" (`settings/SettingsPanels.tsx:565`).
- Control: button.
- Default: not applicable.
- Storage and scope: none (`requestWhatsNewPreview`).
- What it does: opens the What's new window.
- Verdict: MERGE with "Update history". RENAME the button "Open".
- Unclear: yes. "Preview" is the wrong word for a real release note.

### Install updates automatically

- Label and text: "Install updates automatically": "When your AI is done and you are idle, or when you quit." (`settings/SettingsPanels.tsx:576`).
- Control: switch. Desktop app only.
- Default: on (`apps/web/src/state/desktopUpdate.ts:105`).
- Storage and scope: client local storage key `leonidas-safe-updates`, this device.
- What it does: the app installs a downloaded update at a quiet moment. Proof: `apps/web/src/state/desktopUpdate.ts:93`.
- Verdict: KEEP on.
- Unclear: no.

### Tell me about updates

- Label and text: "Tell me about updates": "Updates still install by themselves." Options "Notable only", "All updates", "Never" (`settings/SettingsPanels.tsx:589`).
- Control: select. Desktop only.
- Default: All updates (`apps/web/src/state/desktopUpdate.ts:107`).
- Storage and scope: same store as above.
- What it does: controls when the "Update ready" pill shows. Small fixes still install.
- Verdict: KEEP. The list puts "Notable only" first although the shipped default is "All updates"; reorder.
- Unclear: yes. "Updates still install by themselves" only holds if the switch above is on.

### Update type

- Label and text: "Update type". Desktop: "Use stable updates or nightly updates. You can switch back at any time." Options "Stable", "Nightly". Hosted app: "Changes which version of the hosted app you get." Options "Latest", "Nightly" (`settings/SettingsPanels.tsx:625` to `:670`).
- Control: select. Release-channel builds only (`releaseChannelOnly`).
- Default: Stable.
- Storage and scope: the desktop bridge stores the channel (`setUpdateChannel`). The hosted app switches by URL.
- What it does: picks the update feed. Proof: `settings/SettingsPanels.tsx:410`.
- Verdict: KEEP, folded behind an "Advanced" row. RENAME "Update channel" and say nightly means more bugs.
- Unclear: yes.

### Mobile app (Nightly only)

- Label and text: "Mobile app": "Nightly needs the beta app. The App Store and Google Play versions cannot connect." Buttons "iPhone" and "Android" open QR popovers (`apps/web/src/components/NightlyMobileBeta.tsx:44`).
- Control: popover buttons.
- Default: not applicable.
- Storage and scope: none. Shows on a nightly build, or when Nightly is picked.
- What it does: gives beta app links. The file says to delete it once store apps catch up (`NightlyMobileBeta.tsx:11`).
- Verdict: KEEP until then. The links point at upstream T3 beta groups (`NightlyMobileBeta.tsx:20`), which a Leonidas user cannot use.
- Unclear: no.

### Command line (advanced)

- Label and text: "Command line (advanced)": "For advanced users. Runs Leonidas from a terminal." After "Show": "Run Leonidas's CLI as `t3` from any terminal." or the install path and PATH warnings. Button "Install" or "Remove" (`settings/CliCommandSettingsRow.tsx:57` to `:100`).
- Control: button (Show, then Install or Remove). Desktop only.
- Default: not installed.
- Storage and scope: writes a launcher to disk on this computer.
- What it does: installs a `t3` command. The command name is still the upstream one.
- Verdict: RENAME the installed command to the Leonidas brand, or MOVE the row to Maintenance.
- Unclear: yes.

### Privacy policy

- Label and text: "Privacy policy": "How we handle your data, including the anonymous usage data Leonidas collects." Button "View policy" (`settings/SettingsPanels.tsx:4247`).
- Control: link button.
- Default: not applicable.
- Storage and scope: none.
- What it does: opens `PRIVACY_POLICY_URL`.
- Verdict: KEEP.
- Unclear: no.

### Open source licenses

- Label and text: "Open source licenses": "Notices for the parts, images, and extra tools that Leonidas uses." Button "View licenses" (`settings/SettingsPanels.tsx:4261`).
- Control: link to `/settings/open-source-licenses`.
- Default: not applicable.
- Storage and scope: none.
- What it does: opens the notices page.
- Verdict: KEEP.
- Unclear: no.

---

## Archived chats (`/settings/archived`)

Purpose: list archived chats grouped by project, and unarchive or delete them. Follows the scope picker (`settings/SettingsPanels.tsx:4313`). No stored setting.

### Archived chat rows

- Label and text: one section per project. Each row shows the chat title and "Archived <time> . Created <time>". Empty: "No archived chats" / "No archived chats yet. Archived chats show here." Loading: "Loading archived chats". Error: "Could not load archived chats. Try again." (`settings/SettingsPanels.tsx:4414` to `:4450`).
- Control: button "Unarchive" per row. A right-click menu offers "Unarchive" and "Delete" (`SettingsPanels.tsx:4338`).
- Default: not applicable.
- Storage and scope: reads the archive snapshot of each computer in scope.
- What it does: moves a chat back to the sidebar, or deletes it after a confirm. Proof: `settings/SettingsPanels.tsx:4500`.
- Verdict: KEEP (list of actions). Add a visible Delete button, because Delete only exists in the right-click menu.
- Unclear: yes. Delete is hidden in a context menu.

---

## Rows that are action buttons or status displays, not settings

- AI services: connect tiles and "More services", the "Connect an account" dialog, the Version row and its update button, Reset credits, "Refresh AI service status", ProviderUpdatesAction, device tabs, account menu items (rename, remove, open settings), Codex Setup path rows, the Add usage source dialog and per-source remove.
- Models: hardware pills, "Turn on" (Ollama), "Start Ollama", PC advisor, Compare models, Token report, the table buttons (Get, Run, Stop, Test, Delete, Cancel).
- Project: "Choose icon" and "Choose file" (they open pickers), the Project folders Remove buttons, the Danger remove button.
- Git: Git and Code hosts discovery rows and rescan, GitHub token Save and Remove, "Create a token" link, host Remove buttons.
- Separate copies: none (all rows are settings).
- Computers: Version (update button), Permissions list, Computers list rows (enable switch, remove, add a way to connect, copy tools link, copy trace ID), the Add computer dialog.
- Sharing and access: reachable addresses, Devices that can connect (create link, remove other devices, revoke).
- Task limits: the Inbox note and the "Reset to default" buttons.
- Maintenance: Export, Import, Delete now, "Don't remind again".
- Labs: none.
- About: Your AI your files, Update history, the Version button, Release batch, What is new, Mobile app, Command line, Privacy policy, Open source licenses.
- Archived chats: Unarchive and Delete.

## Hidden behavior that is hardcoded today (candidate new settings)

- Inbox open-task limit fixed at 30: `apps/server/src/taskBoard/TaskBoardService.ts:2783`.
- Default project limit 50 and warn 30 (60 percent), maximum 9999: `apps/web/src/components/taskBoard/capEditor.logic.ts:2`, `:4`, `:6`.
- Voice service address `127.0.0.1:8765`, default throttle 600 s, 2 second timeout: `apps/server/src/taskBoard/voiceLimit.ts:1`, `:2`, `:11`.
- The retention switch always turns on at 8 days, while shipped defaults are 14, 14 and 30: `apps/web/src/components/settings/StorageSettings.tsx:163`, `packages/shared/src/serverSettings.ts:57`. Maximum 3650 days at `StorageSettings.tsx:130`.
- Webhook hold time of 24 hours: `apps/web/src/components/settings/ConnectionsSettings.tsx:1975`.
- Cache snooze presets of 1 hour and 4 hours: `apps/web/src/components/chat/CacheAwareness.tsx:98`.
- Compare-models prompt limit of 4000 characters: `apps/web/src/components/settings/ModelCompareCard.tsx:126`.
- Token report periods of only 7 and 30 days: `apps/web/src/components/settings/TokenReportCard.tsx:43` to `:57`.
- A hard disk is blocked for model storage, and large downloads ask for a confirm. The thresholds live in `apps/server/src/localModels/LocalModelsEngine.ts:242` (values not read).
- `idleClientTtl` is 45 seconds in every profile and has no UI: `packages/shared/src/backgroundActivitySettings.ts:31`.
- Load-balance weights are bucketed to 100, 50, 25, 0: `apps/web/src/components/settings/LoadBalancingSettings.tsx:15`. The stored weight can be any number.
- "Tell me about updates" lists "Notable only" first, while the default is "All updates": `apps/web/src/state/desktopUpdate.ts:107`.
- Nightly beta links point at upstream TestFlight and Google group names: `apps/web/src/components/NightlyMobileBeta.tsx:20`.
- The installed command is named `t3`: `apps/web/src/components/settings/CliCommandSettingsRow.tsx:77`.
- The branch prefix example uses `t3` while the shipped prefix is `leonidas`: `apps/web/src/components/settings/BranchNamingSettings.tsx:88`, `packages/contracts/src/settings.ts:1677`.
- The Add AI account dialog fixes the Account ID format ("Letters, digits, '-', or '_'"): `apps/web/src/components/settings/AddProviderInstanceDialog.tsx:587`.

## Dead or orphan settings

Keys with no row on these tabs, or rows whose key nothing reads:

- `storageCleanup.worktreeSettledAfterDays` and the project `worktreeCleanup` rule of the same name (`packages/contracts/src/settings.ts:1263`, `:1431`): there is no row on Separate copies, and `apps/server/src/storageCleanup.ts` never reads it. It is only copied around in `packages/shared/src/serverSettings.ts:561` and `packages/shared/src/projectSettings.ts:239`, and counted in the "has rules" check at `settings/StorageSettings.tsx:307`. Orphan. REMOVE it, or wire it up.
  - Phase 1 (2026-12-21): removed from the schema, the project rule, the resolver and the rows check.
- `backgroundActivity.overrides.idleClientTtl` (`settings.ts:1211`): resolved in `packages/shared/src/backgroundActivitySettings.ts:94`, but the dialog has no input for it.
- `backgroundActivityProfile`, `automaticGitFetchInterval` and `providerHealthRefreshInterval` as top-level server keys (`settings.ts:1605` to `:1618`): legacy mirrors of `backgroundActivity`. They are written back for old clients (`apps/server/src/serverSettings.ts:216`, `packages/shared/src/serverSettings.ts:682`). No row edits them. Keep for compatibility, then remove once old clients are gone.
- `previousWorktreesDirectories` (`settings.ts:1485`): server-maintained, correctly has no row.
- Duplicated homes, not dead: Git fetch interval and Status check interval each have their own row and also live in the Background activity dialog.
- Not confirmed: `usagePriceOverrides`, `usageModelAliases` and `subscriptionPaidUsd` do not appear on any of these 12 tabs; whether they show on another tab was not checked.
- Not confirmed: a full key-by-key reader scan of all server settings keys did not complete in the time available. Readers were checked only for keys that appear on these 12 tabs.
