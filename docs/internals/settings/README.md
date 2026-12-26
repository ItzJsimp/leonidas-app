# Settings reference

Reference for every Leonidas Settings tab, row, default and scope. Agents read this before they add, change or remove a setting.

## Files

- [inventory-app-and-ai.md](./inventory-app-and-ai.md): General, Appearance, Message box, Changes, Keyboard shortcuts, Screenshots, Chats, Browser, Devices, Tools, Scheduled tasks.
- [inventory-agents-code-system.md](./inventory-agents-code-system.md): AI services, Models, Project, Git, Separate copies, Computers, Sharing and access, Task limits, Maintenance, Labs, About, Archived chats. It also explains the scope model (all computers, one computer, project, checkout).
- [design-audit-2026-12-23.md](./design-audit-2026-12-23.md): the audit of the built 12-tab layout.
- [design-audit-2026-12-24.md](./design-audit-2026-12-24.md): the audit of the flat-row restyle and the smaller window.
- [upstream-t3code.md](./upstream-t3code.md): upstream T3 Code settings work since the fork on 2026-10-20.
- Decisions: the sections below. They come from a design interview on 2026-12-21 (4 rounds).

The inventory files record the state on 2026-12-21, before the redesign. Their verdicts are drafts by the inventory agents. The decisions below replace them where they differ.

## The bar for a setting

Glossary terms: **Setting** and **Advanced setting** in [CONTEXT.md](../../../CONTEXT.md).

1. A row stays a setting only when it is a real personal preference with no single best answer for most users.
2. When one value is good for almost everyone, hardcode it. Delete the row and the key.
3. A setting for rare tuning is an Advanced setting. It sits in a folded "Advanced settings" part at the end of its section. There is no app-wide switch.
4. Power-user and quality-of-life features ship on when they are safe for a new user with one provider.
5. Actions (buttons) and status displays are not settings. They can stay on a page, but they do not count against the bar.

## Numbers before the redesign

- 23 routed tabs, 21 in the sidebar for a new user (Project shows only with a project selected; Scheduled tasks redirects to `/automations`).
- 213 rows across all tabs: draft verdicts were 117 KEEP, 43 MERGE, 17 MOVE, 19 RENAME, 9 DEFAULT-ON, 4 DEFAULT-CHANGE, 10 REMOVE.
- Schema: 61 keys exist only in Leonidas, 75 only in upstream.

## Status

Decided on 2026-12-21 (grill rounds 1 to 4). Phases 1 and 2 are built. Build in 3 phases: defaults and removals, then the tab layout, then the upstream ports. Each phase has a task card.

## Tab map (decided)

12 tabs, grouped by the object the user changes. "(Adv)" marks an Advanced setting. Each section ends with one folded "Advanced settings" part that holds its Advanced rows. It starts folded each time.

Jake chose the folds on 2026-12-26. They replace the app-wide "Show advanced settings" switch from 2026-12-21.

How it works in code (Phase 2, built 2026-12-23):

- **Tabs:** `SETTINGS_NAV_GROUPS` in `settingsSearch.ts` has 4 groups: App, AI, Work, Device. `SettingsTabPanels.tsx` builds a tab from panels. A `SettingsPageContainer` inside another one adds only its rows.
- **Advanced rows:** set `advanced: true` on the row in `settingsSearch.ts`. Put the row in `<AdvancedSettings ids={[...]}>` as the last child of its section, and list its id. `settingsSearch.anchors.test.ts` fails when an id is missing. An advanced item must not have a `targetId`.
- **Search and links:** a result or link that points at a folded row opens its fold.
- **Old links:** `legacySettingsRoutes.ts` maps each old page to its tab and section.

Rows the first map did not name:

- Project grouping, Project order, Working section: Appearance, "Sidebar".
- Add project starts in (Adv): Code, "Project folders".
- Calendars: Agents, after Browser.
- Auto-pick skills: no row. It is an action in the message box plus menu, so there is nothing to turn on or off.
- Run AI work here: an off switch always shows. If it were hidden, nobody could turn it on again.
- Rows marked "(new)" arrive in Phase 3.

1. **General:** Your name. Start with computer. Show menu bar. Time format. Quit key behavior. Keep this computer awake while agents work (new). Notifications: one select (Off, In app, Desktop, Desktop with sound), Quiet hours, Volume (shows only with sound). Updates: Install automatically, Tell me about updates, Update channel (Adv). Privacy: Help improve Leonidas (one switch for usage counts and crash data), Broadcast mode (new), Friends leaderboard, Show my nickname.
2. **Appearance:** Color scheme. Theme. Wallpaper, Adjust image (Adv: blur, brightness, contrast). Interface contrast, Glass opacity (Adv). Leonidas theme extras (grid, glow). Interface font, Monospace font. Message font, Terminal font, Font smoothing (Adv). Chat width. Motion: one select (Full, Reduced, Off) that replaces Calm motion and Panel animations. Word help. Show in sidebar (Marketing, Content, Team). Sidebar rows (new, upstream #42576). Same side panel width in every chat (new, upstream #53406).
3. **Chats:** New chats: Model, Reply style, Permissions, Folder, Reasoning effort, Fallback model when out of usage (new). Message box: Send shortcut, Sending during a reply, Rich text, Shrink when you scroll, Message prediction, Auto-pick skills, Skill folders (Adv). Chat behavior: Show step updates, Show tool calls (new: All, Summary, Hidden), Open chats at my last message (new), When a chat hits a usage limit (one select: Wait, Continue automatically, Pause), Mark chats as done (when merged, after N days), Chat title instructions (Adv), Snooze options (Adv), Offer a handoff when a chat is full (Adv), Write a retro before archiving (Adv).
4. **AI accounts:** Connect tiles. Account card: Display name, Models (show, favorite, order, custom). Binary path, home folder, environment variables, idle compaction (Adv). Update AI tools automatically (new, upstream #55152). Cursor usage reading. Usage sources (Adv).
5. **Local models:** Models table and actions. Ollama turns on by itself when found. Compare models. PC advisor. Token report. Artificial Analysis key (Adv).
6. **Agents:** Helpers: Let agents start helpers, Helpers at once, Daily spend cap, Helper model preferences (Adv, one editor for banned and preferred), Helper models that start without asking (Adv). Model for writing text (titles, commits, pull requests: one row). Browser: AI browser access, Keep website logins for the AI, Browser profiles and default profile, Open links in, Search engine (new), Auto-show floating preview, Show my input in recordings, Default viewport, zoom and appearance (Adv). Devices: Device access (one select: Off, Only me, Me and the AI), Computers that run devices. Tools: Extra tools (MCP servers), Image approval.
7. **Code:** Git: Automatically pull, Default merge method, Remove AI co-author lines, GitHub sign-in and accounts, Other code hosts. Branches: Branch naming. Commits and pull requests: style, Follow pull request templates, Review guides with model and instructions. Separate copies: Start from the latest remote branch, Location, Cleanup (deleted chats, inactive after 14 days, finished), What protects a copy from cleanup, Submodules (Adv). Changes view: Hide whitespace-only changes, Changed files start collapsed, Colors for changes, Wrap long lines, Open panels when the AI changes files.
8. **Project** (shows only with a project selected): Name, Icon (one dialog), New chats defaults, Actions, Folders and Remove.
9. **Computers:** This computer (name, icon, Run AI work here (Adv)). Computer list and Add computer. Share work between computers. Let other devices on my network connect, addresses, Tailscale HTTPS. Remote access. Send AI activity to my phone. Devices that can connect. WSL. GitHub sharing between computers (Adv).
10. **Capture:** Voice dictation (one Groq key field), Start and stop shortcut, Hold-to-talk shortcut, Mouse button and mode, Reset shortcuts. Screenshots: on or off, Include app text, Capture shortcut, Shortcut action, Capture sound, Capture effects (one switch for flash and animations). Voice limit per source (Adv).
11. **Shortcuts:** the keyboard shortcut list. Upstream adds unassign and search (Phase 3).
12. **System:** Background activity (profile, Adv dialog with Git fetch and status check intervals). Delete old files (browser artifacts 14 days, logs 30 days). Cache warnings (one switch). Usage history retention (new, Adv, 92 days). Back up this device's settings. Task limits (per project, AIOS rules). Labs. About (version, What is new with update history, command line, privacy policy, open source licenses). Archived chats.

## Rows removed (hardcode the best value)

- Show skills in slash menu: always on.
- Unpin confirmation and Archive confirmation: no prompt, an undo toast instead. Delete confirmation stays on, with no row.
- Show replies as they are written: always paragraph by paragraph.
- Render math: always on, loaded on first use.
- Message box context strip: always on.
- Layout of changes: the toolbar toggle sets it. No settings row.
- Browser recording frame rate: always 30.
- Auto-pick engine, Auto-pick model IDs, Skill limit for Auto-pick: automatic.
- Prediction source, Local prediction model, Online prediction model, Online prediction limit: automatic.
- AI service update checks: always on.
- Continue chats after restarts: always on.
- Pause cache expiry notices and the 5 other cache switches: replaced by one Cache warnings switch.
- Status check interval and Git fetch interval rows: only in the Background activity dialog (Adv).
- Plan mode (legacy): removed, as upstream did in #33131.
- Terminal close confirmation (upstream #35305): always on, no row.
- Developer-only rows leave user settings: Build label, Tester name, Release batch. They show only in dev builds.
- Orphan key `storageCleanup.worktreeSettledAfterDays`: delete. Nothing reads it.

## Default changes

- Sending during a reply (`followUpBehavior`): `steer` (was `queue`).
- Permissions for new chats: Auto on fresh installs. Saved values do not change.
- Automatically pull: on. It acts only on folders with no local changes and no own commits.
- Delete old browser artifacts (14 days) and Delete old log files (30 days): on. The switch turns on at the shipped value, not at 8.
- Delete inactive separate copies: the switch turns on at 14 days. It stays off by default. Other copy cleanup stays off.
- Notifications: Desktop with sound in the desktop app. In-app notifications are part of the same select.
- Open panels when the AI changes files (Proactive panels): on.
- Ollama account: on when Ollama is found.
- Send AI activity to my phone: on once a phone is paired.
- Keep this computer awake while agents work (new): on.
- Show tool calls (new): All. Open chats at my last message (new): on. Shared panel width (new): on.
- Update AI tools automatically (new): on.

Second pass, decided on 2026-12-24: see [defaults.md](./defaults.md).

## Upstream ports (Phase 3)

All 4 bundles from [upstream-t3code.md](./upstream-t3code.md) are approved. Re-implement each with the upstream pull request as the spec.

- **Settings shell (built 2026-12-26):** hide tabs with nothing to show (`hiddenSettingsPaths()`), explain disabled controls (#31688), search by section heading (#53332). Upstream #45136 hides links in the app sidebar instead, and "Show in sidebar" already does that here. Still open: Labs graduation and first-visit warning (#33131, #54902).
- **Agent power (built 2026-12-26):** Ollama turns on when it has models. Fallback model when out of usage (#26164), keep the computer awake (#34128), idle compaction defaults (#23037), automatic CLI updates (#55152). Not ported: idle compaction defaults, and the fallback for generated titles and commit text.
- **Chat and sidebar (built 2026-12-26, except the sidebar rows):** open at last message (#54974), Ctrl+Tab recent chats (#36480), shared panel width (#53406), show tool calls (#30000). Jake gave Ctrl+Tab to recent chats, so the pane swap keeps only Ctrl+Shift+Period. The sidebar row editor (#42576) gets its own pull request. Not ported: the Zen level of #30000, and the server part of #54974 that loads your message for a turn over 500 rows.
- **Privacy and safety:** broadcast mode (#57681), terminal close confirmation (#35305, as behavior only), usage history retention (#28111).
- **New from the inventory:** browser search engine row (keys `browserSearchEngine` and `browserCustomSearchUrl` exist with no row), dictation shortcut recorder on macOS (the hook has Mac defaults, the UI is Windows only).

## Copy rules for every row

- The label names what changes, in plain words: "Automatically pull", not "Git auto-pull".
- The helper text is one sentence about the effect: "Pulls new commits into folders that have no changes."
- No internal or upstream names in labels: no "T3 Connect", "EAS", "turn", "prompt cache". Explain "MCP" once as "Extra tools (MCP servers)".
- One word for one thing in every tab. Use the terms in [docs/user/glossary.md](../../user/glossary.md).
- Each select option says the outcome: "Send right now" and "Wait until the reply ends", not "Steer" and "Queue".
- No helper text when the label says it all (AGENTS rule 26: fix the layout, not the copy).

## Rules for adding a setting later

1. Pass the bar above. When in doubt, ship the behavior with no row.
2. Put the row on the tab that names its object. Never add a tab for one row.
3. Mark rare tuning as Advanced.
4. Add the row to `settingsSearch.ts`, with its section heading in `searchTerms`, and to the inventory file for its tab, in the same commit.
