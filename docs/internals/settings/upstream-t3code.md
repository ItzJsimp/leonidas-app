# Upstream T3 Code settings work since the fork

Checked on 2026-12-21 against `pingdotgg/t3code` `main` and release `v0.1.17` (2026-12-19).

## Fork point

- Leonidas forked at upstream `fe27e8e3dc1` (2026-10-20).
- Upstream `main` is about 15,086 commits ahead of that point. About 1,050 of those commits touch `apps/web/src/components/settings/` or `packages/contracts/src/settings.ts`. 223 of those are features or refactors.
- A few upstream features were ported to Leonidas by hand after the fork (thread title instructions, snooze presets). Most were not.
- Port method: re-implement each feature in Leonidas, with the upstream pull request as the spec. A cherry-pick across 15,000 commits mostly conflicts.

## Sidebar: upstream compared with Leonidas

Upstream groups today, from `apps/web/src/components/settings/settingsSearch.ts` on upstream `main`:

- **Preferences** (heading hidden): General, Appearance, Chat, Diffs & pull requests, Keybindings, Voice, SnapShots
- **Agents:** Providers, Tools, Threads, Browser, Devices, Scheduled tasks
- **Code:** Projects, Source control & issues, Worktrees
- **Connections:** Environments, Sharing & access, Secrets
- **More** (heading hidden): Maintenance, Labs, About, Archive

Differences from Leonidas:

- Upstream has no Models tab and no Task limits tab.
- Upstream shows Scheduled tasks in the sidebar. Leonidas has the route but no sidebar entry.
- Upstream hides Tools when no environment has MCP servers, and Secrets when no environment has secret providers (`settingsNavGroups()`).
- Upstream adds Voice (Leonidas uses Scribe instead) and Secrets (1Password and other secret providers).

## Default changes upstream made after the fork

Shared keys with a different default:

- `followUpBehavior`: Leonidas `queue`, upstream `steer` (#24718, "follow-ups steer the running turn by default").
- `branchNamePrefix`: `leonidas` compared with `t3`. Brand only.
- `mcpServers`: array in Leonidas, record in upstream. Shape change, not a default.

Upstream defaults turned on in feature commits:

- Tab complete is on by default and moves to Settings > Threads (#53066).
- Inactive threads auto-settle after 7 days by default (#32325).
- Keep the computer awake while agents work: on (`keepAwakeWhileAgentsWork = true`, #34128).
- Working section in the sidebar is on by default (#25190).
- Linked environments leave Labs and are always on (#52140).
- New design is on by default (#25324).

## Settings shell patterns worth copying

- **Hide tabs that do not apply** (#45136, `settingsNavGroups()`). Fewer tabs for a new user.
- **Essentials first, the rest folded under Advanced** (#53099, Voice). Leonidas decided on one global advanced switch instead (see the grill log).
- **Explain why a control is unavailable** (#31688).
- **Search by section heading** (#53332).
- **Labs cleanup:** promote stable features, remove plan mode and old toggles (#33131). Labs asks first-time visitors to accept that features are unstable (#54902).
- **Restore device defaults** also resets sidebar rows, thread details, font smoothing (#47764, #47970).
- **Settings and Usage open as large modals over the thread** (#24847).

## New settings upstream added after the fork

Agents and providers:

- Fall back to another model when the default provider is out of usage (`fallbackModelSelection`, #26164).
- Idle compaction global default with per-instance overrides (`idleCompaction`, #23037).
- Let each environment opt into automatic CLI updates (`autoUpdateProviders`, #55152).
- Codex native background compaction, Labs (`backgroundCompactionEnabled`, #52992).
- Suggest the next prompt after a turn (`promptSuggestionsEnabled`, default on, #28047, #55495). Leonidas has its own prompt prediction.
- Text generators: model APIs write titles, commits and transcript cleanup (`textGenerators`, #33147).
- MCP servers and skills per thread, with settings defaults (`disabledSkills`, `disabledAgentMcpServers`, #45175). Manage MCP servers in Settings > Tools in a compact table (#47948, #49729).
- Ask before reading each agent's usage history and sign-in (#43948).

Chats and sidebar:

- Open threads at your last message, opt-in (`openThreadsAtLastUserMessage`, #54974).
- Ctrl+Tab switches between recently used threads (#36480). Shortcut to toggle read status (#56430). Jump to previous or next turn (#57270).
- Customizable sidebar thread rows (`sidebarRowLayout`, #42576).
- Choose what the thread details card shows (`threadDetailsItems`, `threadDetailsOrder`, #26904).
- Thread groups with icon, color and tint, experimental (`threadGroupsEnabled`, `sidebarThreadGroupTint`, #51000, #51385).
- Tag threads and hide tagged threads while recording (`hideTaggedThreads`, #29053).
- Hide tool calls so threads read like a chat (`toolCallVisibility`, #30000, promoted in #33131).
- Effort shown as words (`effortDisplay = "label"`).

Panels and layout:

- HTML preview width separate from chat width (`htmlPreviewWidth`, #41663).
- Share the right panel width across threads (`sharedPanelWidth`, #53406).
- Thread pop-out windows (`threadPopoutWindowsEnabled`, #49694, #51939).

Privacy and safety:

- Broadcast mode masks sensitive details during screen sharing (`broadcastMode`, #57681).
- Terminal close confirmation is optional (`confirmTerminalClose`, default on, #35305).
- Usage history retention in days (`usageHistoryRetentionDays = 92`, #28111).
- Require approval for new T3 Connect devices (`requireConnectDeviceApproval`, #36419).
- Setting and managed policy to turn off the preview tunnel (`enablePreviewTunnel`, #39415).
- Managed policy for organization-wide configuration (#27197).

Notifications:

- Desktop and mobile notifications can skip finished turns and fire only when a thread needs you (`notificationsOnlyWhenNeeded`, #61466, #53147).

Language and access:

- UI language picker with 10 translations (`language`, #31313 and others).
- Screen reader announcements and window title (`screenReaderAnnouncements`, `screenReaderWindowTitle`, #33900, #34697).

Attachments:

- Turn off image attachment resizing (#52130).

Maintenance:

- Reclaim freed database space in one click (#32941).
- Agent feedback lives in Labs and is off by default (#59831 reverted #59839).

## Verdicts

Verdicts are set in the grill session `logs/grill-sessions/2026-12-21-settings-redesign.md`. The README of this folder holds the final list.
