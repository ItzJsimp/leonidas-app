# Error-states audit: apps/web

Date: 2026-12-20. Build: v0.124.318+18 (dev). Scope: every route in [apps/web/src/routes](../apps/web/src/routes). Audit only, no source edits.

## Method

- Server: `scripts/dev-isolated.ps1 -Mode web -FirstRun -PortOffset 23000`, incognito preview tab, 1280 px and 390 px.
- **No provider (NP)** and **empty list (EL)**: the first-run sandbox has no AI sign-in, no AIOS and no projects, so one sweep covers both states.
- **Server stopped (SD)**: only the API server process stopped, Vite still served the page. The sweep used in-app navigation, plus one cold reload of `/tasks`.
- **One failed request (FR)**: a page script renamed the first data request after navigation (`zz.injectedFailure`), so the server answered with an error. The injected request is in the table.
- Screenshot folder: `%USERPROFILE%\.t3\userdata\browser-artifacts\` (outside the repo). Screenshot names below are file names in that folder.
- Scribe screenshots hold host dictation text (see Harness gaps). Keep them local.

## Counts

- **Blockers:** 2
- **Friction:** 6
- **Polish:** 3

## Findings, ranked

### Blockers

**B1. No server-down notice anywhere.** With the server stopped, no banner, toast or status says so. Pages spin forever (Mail, Content, Marketing, Git, all 7 Trading tabs), keep skeletons (Projects) or show nothing. Only the chat view has reconnect UI.

- Fix: one shell banner "Cannot reach Leonidas on this computer. Retrying..." from the environment connection state, plus a timeout that turns `WindowLoading` into an error with Retry.
- Owner: [routes/_chat.tsx](../apps/web/src/routes/_chat.tsx), state from [state/shell.ts](../apps/web/src/state/shell.ts), loading view [RailWindow.tsx:85](../apps/web/src/components/twoState/RailWindow.tsx#L85).

**B2. Server down shows false zeros.** A cold load of `/tasks` with the server down shows "All open 0 / Today 0 / 0 open". `/files` shows "All 0 Images 0 Documents 0". `/pull-requests` shows an empty filter bar. A user can read this as "my tasks are gone".

- Fix: render counts only when the query has data; show the B1 state instead of 0.
- Owner: [TasksPage.tsx](../apps/web/src/components/taskBoard/TasksPage.tsx), [FilesWindow.tsx](../apps/web/src/components/windows/files/FilesWindow.tsx), [LeonidasPullRequestsPage.tsx](../apps/web/src/components/pullRequest/LeonidasPullRequestsPage.tsx).

### Friction

**F1. Endless loading per page (server down).** "Loading mail", "Loading deals", "Loading...", "Checking this folder...", a Trading spinner and Projects skeletons never resolve. B1 fixes the message. Each page also needs an error branch after a timeout.

- Owner: [MailView.tsx:311](../apps/web/src/components/mail/MailView.tsx#L311), [ContentView.tsx:291](../apps/web/src/components/content/ContentView.tsx#L291), [MarketingView.tsx:118](../apps/web/src/components/marketing/MarketingView.tsx#L118), [GitDashboardPage.tsx:191](../apps/web/src/components/git/GitDashboardPage.tsx#L191), [ProjectsWindow.tsx:65](../apps/web/src/components/windows/projects/ProjectsWindow.tsx#L65), `routes/_chat.trading.*.tsx`.

**F2. Thread on an unknown computer renders a blank pane.** `/<unknown-env>/<thread>` shows the chat list and an empty main area, with no message. The sidebar "Leonidas Chat" link then keeps pointing at that dead route. A known environment with a missing thread correctly redirects to a new chat.

- Fix: when the environment is not in the registry, show "This chat is on a computer that is not connected" with "New chat", and do not store the route as the last chat.
- Owner: [ThreadRouteView.tsx](../apps/web/src/components/ThreadRouteView.tsx).

**F3. Trading tabs: error text, no action.** All 7 Trading routes show "The ... could not read your ledger. Check that this is a Trading workspace." The same text shows for a non-Trading workspace and for a failed request. It has no button.

- Fix: one shared view with "Switch workspace" and "Try again" (refetch), and a different line for "not a Trading workspace" and "read failed".
- Owner: [_chat.trading.dashboard.tsx:34](../apps/web/src/routes/_chat.trading.dashboard.tsx#L34) and the 6 sibling routes.

**F4. Agents page: instruction with no button.** "Add your AIOS folder as a project, then open Agents again." has no Add button next to it.

- Fix: add an "Add AIOS folder" button that opens the add-project flow.
- Owner: [HomeChat.tsx:94](../apps/web/src/components/home/HomeChat.tsx#L94).

**F5. Chat with no AI account: wrong send-button reason.** The disabled send button says "Computer not connected". The real cause is no AI account. `noProviderAvailable` is folded into `isEnvironmentUnavailable`. The "Open AI account settings" link is correct.

- Fix: pass a separate reason, label "Connect an AI account to send".
- Owner: [ChatComposer.tsx:6684](../apps/web/src/components/chat/ChatComposer.tsx#L6684), [ComposerPrimaryActions.tsx:287](../apps/web/src/components/chat/ComposerPrimaryActions.tsx#L287).

**F6. Scribe: failed settings read is silent.** When `scribe.getSettings` fails, the header switch stays off and disabled, and the settings row under Start keeps grey skeletons. No error shows and no retry is offered.

- Fix: when settings are `null` after an error, show "Could not read Scribe settings" with Retry.
- Owner: [ScribePage.tsx:92](../apps/web/src/components/scribe/ScribePage.tsx#L92).

### Polish

**P1. `/new` with no prompt is a dead end.** "Could not open the link. This link has no prompt." has no button. The sidebar is the only way out.

- Fix: add "Start a new chat".
- Owner: [_chat.new.tsx](../apps/web/src/routes/_chat.new.tsx).

**P2. Settings, Archived chats: endless loading when server down.** "Loading archived chats. Checking the connected computers." never resolves. The other 22 Settings panels show cached values or a clear line, for example "Reconnect ... to change its settings".

- Fix: same timeout-to-error as F1.
- Owner: `ArchivedThreadsPanel` in [SettingsPanels.tsx](../apps/web/src/components/settings/SettingsPanels.tsx).

**P3. `/connect` logs a render crash before its redirect.** With CLI auth routes off, the console logs `useSidebar must be used within a SidebarProvider` and `Error in route match: __root__/`, then the page redirects to a new chat. Nothing visible breaks. This is console only, so it has no screenshot. It was seen with in-app navigation, not tested on a cold load.

- Fix: redirect in `beforeLoad` so the chat layout does not render.
- Owner: [connect.tsx](../apps/web/src/routes/connect.tsx).

## Harness gaps (not counted)

- `-FirstRun` is not fully isolated. Scribe, Meetings and Images show the host computer's real data (dictations, meetings, 124 images), and a host "Discord call detected" prompt appears. So the empty states of those 3 pages are **not reached**. Owner: [scripts/dev-isolated.ps1](../scripts/dev-isolated.ps1) (Scribe data source not sandboxed).
- The FR injection fails only the first non-subscription request. React Query retries hide most single failures, so "ok" in FR means "recovered or not visible".

## Route matrix

Legend: ok, bad (finding id), not reached (reason). Redirects show the target. Screenshot ids are listed after the table.

| Route                                               | NP                                | EL                         | SD                                               | FR (request failed)                   |
| --------------------------------------------------- | --------------------------------- | -------------------------- | ------------------------------------------------ | ------------------------------------- |
| `/` -> new chat                                     | bad F5 [s1]                       | ok                         | ok (chat reconnect UI)                           | ok (`trading.crew`)                   |
| `/command-center`                                   | ok                                | ok                         | ok (cached)                                      | ok (`taskBoard.workspace`)            |
| `/today`                                            | ok                                | ok                         | ok                                               | ok (`taskBoard.aiosDirection`)        |
| `/inbox`                                            | ok                                | ok                         | ok                                               | ok                                    |
| `/mail`                                             | ok                                | ok                         | bad F1 [s2]                                      | not reached: no request               |
| `/tasks`                                            | ok                                | ok                         | bad B2 [s3]                                      | ok (`taskBoard.views`)                |
| `/projects`                                         | ok                                | ok                         | bad F1 [s4]                                      | not reached: no request               |
| `/scribe`                                           | ok                                | not reached: host data     | ok (host Scribe)                                 | bad F6 [s5]                           |
| `/meetings`                                         | ok                                | not reached: host data     | ok                                               | ok (`scribe.meetings`)                |
| `/images`                                           | ok                                | not reached: host data     | ok                                               | not reached: no request               |
| `/files`                                            | ok                                | ok                         | bad B2 [s6]                                      | ok (`files.list`)                     |
| `/usage`                                            | ok ("Add account")                | ok                         | ok [s7]                                          | ok (`server.refreshProviders`)        |
| `/automations`                                      | ok                                | ok                         | ok                                               | ok (`hardware.getLimits`)             |
| `/content`                                          | ok                                | ok                         | bad F1 [s8]                                      | not reached: no request               |
| `/developer` -> `/git`                              | ok                                | ok                         | bad F1 [s9]                                      | not reached: no request               |
| `/git`                                              | ok                                | ok                         | bad F1 [s9]                                      | not reached: no request               |
| `/library`                                          | ok                                | ok                         | ok                                               | not reached: no request               |
| `/marketing`                                        | ok                                | ok                         | bad F1 [s10]                                     | not reached: no request               |
| `/memory`                                           | ok                                | ok                         | ok                                               | ok (`teachStatus.sync`)               |
| `/new`                                              | ok                                | bad P1 [s11]               | bad P1 [s11]                                     | not reached: no request               |
| `/pull-requests`                                    | ok                                | ok                         | bad B2 [s12]                                     | ok                                    |
| `/subagents`                                        | ok                                | bad F4 [s13]               | ok                                               | ok (`subagentRuns.list`)              |
| `/team`                                             | ok                                | ok                         | ok                                               | ok (`automations.list`)               |
| `/words`                                            | ok                                | ok                         | ok                                               | ok (`content.list`)                   |
| `/welcome`                                          | ok                                | ok                         | ok                                               | ok (`filesystem.inspectFolder`)       |
| `/brain` -> `/memory`                               | ok                                | ok                         | ok                                               | ok                                    |
| `/system-care` -> `/automations`                    | ok                                | ok                         | ok                                               | ok (`hardware.getLimits`)             |
| `/trading/dashboard`                                | ok                                | bad F3 [s14]               | bad F1 [s15]                                     | bad F3 [s14] (`trading.state`)        |
| `/trading/accounts`                                 | ok                                | bad F3 [s16]               | bad F1 [s17]                                     | bad F3 [s16]                          |
| `/trading/crew`                                     | ok                                | bad F3 [s18]               | bad F1 [s19]                                     | bad F3 [s18]                          |
| `/trading/journal`                                  | ok                                | bad F3 [s20]               | bad F1 [s21]                                     | bad F3 [s20]                          |
| `/trading/library`                                  | ok                                | bad F3 [s22]               | bad F1 [s23]                                     | bad F3 [s22] (`trading.libraryIndex`) |
| `/trading/money`                                    | ok                                | bad F3 [s24]               | bad F1 [s25]                                     | bad F3 [s24]                          |
| `/trading/risk`                                     | ok                                | bad F3 [s26]               | bad F1 [s27]                                     | bad F3 [s26] (`trading.riskRules`)    |
| `/draft/<unknown>` -> new chat                      | bad F5 [s1]                       | ok                         | ok                                               | ok                                    |
| `/<env>/<thread>` unknown env                       | ok                                | bad F2 [s28]               | bad F2 [s28]                                     | not reached: no request               |
| `/<env>/<thread>` known env, missing thread         | ok                                | ok (redirects to new chat) | not reached: server needed                       | not reached                           |
| `/projects/<unknown>` -> `/settings/projects`       | ok                                | ok                         | ok                                               | ok                                    |
| `/connect` -> new chat                              | ok                                | polish P3 (console only)   | ok                                               | not reached: no request               |
| `/connect-agent`                                    | ok                                | ok                         | ok ("Could not reach this computer. Try again.") | not reached: no request               |
| `/settings` -> `/settings/general`                  | ok                                | ok                         | ok                                               | ok (`teachStatus.sync`)               |
| `/settings/about`                                   | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/access`                                  | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/appearance`                              | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/archived`                                | ok                                | ok                         | bad P2 [s29]                                     | not reached: no request               |
| `/settings/browser`                                 | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/chat`                                    | ok                                | ok                         | ok                                               | ok                                    |
| `/settings/connections` -> `/settings/environments` | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/devices`                                 | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/diffs`                                   | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/environments`                            | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/general`                                 | ok                                | ok                         | ok                                               | ok (`teachStatus.sync`)               |
| `/settings/integrations` -> `/settings/browser`     | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/keybindings`                             | ok                                | ok                         | ok ("Connect an environment...")                 | not reached: no request               |
| `/settings/labs`                                    | ok                                | ok                         | ok                                               | ok                                    |
| `/settings/limits`                                  | ok                                | ok                         | ok                                               | ok (`taskBoard.workspace`)            |
| `/settings/maintenance`                             | ok                                | ok                         | ok                                               | ok (`server.getStorageCleanupReport`) |
| `/settings/models`                                  | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/open-source-licenses`                    | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/projects`                                | ok                                | ok                         | ok                                               | ok (`automations.list`)               |
| `/settings/providers`                               | ok                                | ok                         | ok ("Reconnect ... to change its settings")      | not reached: no request               |
| `/settings/scheduled-tasks` -> `/automations`       | ok                                | ok                         | ok                                               | ok                                    |
| `/settings/snap-shot`                               | ok                                | ok                         | ok                                               | ok                                    |
| `/settings/source-control`                          | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/storage` -> `/settings/maintenance`      | ok                                | ok                         | ok                                               | ok                                    |
| `/settings/threads`                                 | ok                                | ok                         | ok                                               | ok (`server.refreshProviders`)        |
| `/settings/tools`                                   | ok                                | ok                         | ok                                               | not reached: no request               |
| `/settings/worktrees`                               | ok                                | ok                         | ok                                               | ok                                    |
| `/pair`                                             | not reached: pairing token in use | not reached                | not reached                                      | not reached                           |

"not reached: no request" means no data request fired in the 3 s after navigation. Data came from cache or a subscription.

## Screenshots

Each line: id, 1280 px file, 390 px file. Folder: `%USERPROFILE%\.t3\userdata\browser-artifacts\`.

- s1 chat, no AI account: `browser-screenshot-localhost-mxwscp3h-50d4d55b.png`, `browser-screenshot-localhost-mxwsei0j-75c843ff.png`
- s2 `/mail` down: `browser-screenshot-localhost-mxws5bjj-3de95b2c.png`, `browser-screenshot-localhost-mxws7mcm-e0f0ba49.png`
- s3 `/tasks` down: `browser-screenshot-localhost-mxws5f60-b3432b75.png`, `browser-screenshot-localhost-mxws7qj0-6de9e81c.png`
- s4 `/projects` down: `browser-screenshot-localhost-mxws5jjd-a4ddf526.png`, `browser-screenshot-localhost-mxws7uxw-ea9f7bb5.png`
- s5 `/scribe` failed settings (holds host data): `browser-screenshot-localhost-mxwscws9-02bb2c63.png`, `browser-screenshot-localhost-mxwseppe-7c9c379a.png`
- s6 `/files` down: `browser-screenshot-localhost-mxws5o29-7c78c7d4.png`, `browser-screenshot-localhost-mxws7z9q-05e8eef3.png`
- s7 `/usage` down (ok, for reference): `browser-screenshot-localhost-mxws7h9r-53da6dd3.png`, `browser-screenshot-localhost-mxws9cz1-aab73804.png`
- s8 `/content` down: `browser-screenshot-localhost-mxws5s52-6e2b17b7.png`, `browser-screenshot-localhost-mxws8395-a5a44673.png`
- s9 `/git` down: `browser-screenshot-localhost-mxws65ez-d29fe319.png`, `browser-screenshot-localhost-mxws8h1n-7e1a3be6.png`
- s10 `/marketing` down: `browser-screenshot-localhost-mxws5wza-be1467c2.png`, `browser-screenshot-localhost-mxws87wo-331fc856.png`
- s11 `/new`: `browser-screenshot-localhost-mxwscbbj-228dfff7.png`, `browser-screenshot-localhost-mxwsdu71-d06285bc.png`
- s12 `/pull-requests` down: `browser-screenshot-localhost-mxws614n-106a3a45.png`, `browser-screenshot-localhost-mxws8cqb-f12d6f77.png`
- s13 `/subagents`: `browser-screenshot-localhost-mxwscf94-aead220e.png`, `browser-screenshot-localhost-mxwsdy3s-da24baed.png`
- s14 `/trading/dashboard` error: `browser-screenshot-localhost-mxwsd1j6-dd80c3f7.png`, `browser-screenshot-localhost-mxwseto1-2224725b.png`
- s15 `/trading/dashboard` down: `browser-screenshot-localhost-mxws69h9-0a1fcaee.png`, `browser-screenshot-localhost-mxws8l5y-2e14326a.png`
- s16 `/trading/accounts` error: `browser-screenshot-localhost-mxwsd5ia-9e5c0a54.png`, `browser-screenshot-localhost-mxwsexl8-b5b2138d.png`
- s17 `/trading/accounts` down: `browser-screenshot-localhost-mxws6dkf-5fba8e38.png`, `browser-screenshot-localhost-mxws8p2s-639f9cf5.png`
- s18 `/trading/crew` error: `browser-screenshot-localhost-mxwsd9k3-f702b223.png`, `browser-screenshot-localhost-mxwsf1g9-4a1be929.png`
- s19 `/trading/crew` down: `browser-screenshot-localhost-mxws6hje-436b31a4.png`, `browser-screenshot-localhost-mxws8t5l-39fc3e8c.png`
- s20 `/trading/journal` error: `browser-screenshot-localhost-mxwsddhl-2fd2582e.png`, `browser-screenshot-localhost-mxwsf5af-c61331da.png`
- s21 `/trading/journal` down: `browser-screenshot-localhost-mxws6ln4-6733ff78.png`, `browser-screenshot-localhost-mxws8x6p-a1c4b9e8.png`
- s22 `/trading/library` error: `browser-screenshot-localhost-mxwsdhjw-ce2c7865.png`, `browser-screenshot-localhost-mxwsf94m-694b8713.png`
- s23 `/trading/library` down: `browser-screenshot-localhost-mxws6pom-cdcd5ec2.png`, `browser-screenshot-localhost-mxws917m-2f310559.png`
- s24 `/trading/money` error: `browser-screenshot-localhost-mxwsdlhi-40b58f8b.png`, `browser-screenshot-localhost-mxwsfcza-71065a47.png`
- s25 `/trading/money` down: `browser-screenshot-localhost-mxws6uom-a0f4b7af.png`, `browser-screenshot-localhost-mxws959k-39036f05.png`
- s26 `/trading/risk` error: `browser-screenshot-localhost-mxwsdpg4-16c110e5.png`, `browser-screenshot-localhost-mxwsfh5o-cf06c218.png`
- s27 `/trading/risk` down: `browser-screenshot-localhost-mxws6yoy-f19cc054.png`, `browser-screenshot-localhost-mxws993k-11676670.png`
- s28 unknown-env thread, blank: `browser-screenshot-localhost-mxwscjca-32ac51ab.png`, `browser-screenshot-localhost-mxwsedqt-138fd90c.png`
- s29 `/settings/archived` down: `browser-screenshot-localhost-mxwsjzot-4041e763.png`, `browser-screenshot-localhost-mxwsk1dh-c2f1b09a.png`

FR screenshots for Trading reuse the EL ids: the failed-request render matches the empty render.
