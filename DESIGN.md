# Leonidas design system

Every UI change in this app follows this file. Values live in one token file; this file says how to use them. If this file and the code disagree, fix one of them in the same commit.

- **Token file (color values):** [`packages/shared/src/themePalettes.ts`](./packages/shared/src/themePalettes.ts). Web, mobile and native surfaces read it.
- **Token wiring (type, space, radius, motion, color roles to CSS):** [`apps/web/src/index.css`](./apps/web/src/index.css), `@theme` and `:root` blocks.
- **Boot copy:** [`apps/web/index.html`](./apps/web/index.html) keeps 4 splash colors per built-in theme. [`themeBoot.test.ts`](./apps/web/src/themeBoot.test.ts) fails when they drift from the token file.
- **Generated:** [`apps/mobile/generated-uniwind-themes.css`](./apps/mobile/generated-uniwind-themes.css). Run `node scripts/generate-uniwind-themes.mts` in `apps/mobile` after a token change.
- **Design canvas:** Doop, canvas "Leonidas app" (`B6wLKwpAtC`) holds the approved default theme on its `Design system` page.

## Principles

1. **Quiet surfaces, loud intent.** Surfaces are neutral graphite grays. Color appears only where the user acts or where state changes.
2. **One job per color.** Red acts. Blue shows state. Rose means error. Amber means warning. Never reuse a color for another job.
3. **Dense and calm.** Dense lists, short rows, small type. Hierarchy comes from weight and gray steps, not from boxes and shadows.
4. **Tokens only.** No hex, font name, radius or duration typed in a component. If a value is missing, add a token first.
5. **Designed in Doop first.** Jake picks from rendered frames of the real screen. The agent builds only the approved frame.

## Screen rules

Apply these to new screens and to every part you change. An approved exception in this file wins.

### Copy

- Delete text the user can act without. Show each fact once per page.
- Use customer words, with one term per concept on every surface. Keep code terms out of the UI.
- Write plain, literal copy: no slogans or "X, not Y" phrasing.
- Name the exact action on a button: "Create task", not "Submit".
- Give each input one visible label. Add a line below only for an error or a required format.
- Put secondary help in a tooltip. Keep text the user needs on the page, because phones have no hover.
- Use sentence case. No eyebrow labels or "01" numbering.
- Separate facts with layout, not with `·` or `|`.
- A search hint names what it searches: "Search models", with no trailing dots. Dots mean work in progress: "Loading…".
- State a result plainly: "Copied". End titles, labels, buttons and hints without a period or an exclamation mark.
- A change names its reference: "12% more than last month".

### Less UI

- Show a count, timestamp, KPI tile or share bar only when it helps the user act or decide.
- Separate with space first, then one hairline. Never nest borders or use a colored left border.
- Use a badge only for an exception the user must notice.
- No decorative glows, gradients, pulsing dots or icons. Never use the `Sparkles` icon. Pick one that matches the meaning.
- A stat card is a label, a figure and its change. A mini chart needs its own reason.
- In a chart, one series leads in color and the rest stay gray. Use more hues only when the user must tell the series apart.
- Icons in one list share one size, one stroke and one column, in the color of their text.
- Hide a section that does not apply.

### Slop check

Run the `unslop` skill in Polish mode on each new or redesigned screen, before `design-audit`. The lint rule `t3code/no-slop-classes` blocks the signs that a class name shows.

- **Swap test:** put another product's name on the screen. If nothing looks wrong, use this product's own nouns, data and pictures.
- **Approved, so keep them:** the new chat greeting, the helmet and red dots, the Snowfall theme, the shine on a running tool, pulses on live work, and the red fill of the current rail page.

### Layout and behavior

- Give each view one dominant element, and put each control next to what it changes.
- Keep the main content above the fold at 1366x768.
- Use the shared page container (`WorkspacePageContainer`, or `SettingsPageContainer` in Settings). Use its full width before you wrap or truncate rows and tables.
- Reserve space for loading, hover and selected states, so nothing shifts.
- Make the full row clickable, with a cue visible before hover.
- Use one skeleton that matches the final layout. Never show an empty state while data loads.
- Never open a modal from a modal.
- Keep tabs and filters in the URL.
- Apply a change to all sibling pages, and remove the code it makes obsolete.
- Show the logo for a known brand or integration, with an accessible name.
- Show isolated points on charts.

## Tokens

### Color roles

The default dark theme is **Graphite** (Jake's pick, 2026-11-06): the T3 Original dark values, lifted halfway toward the public "T3 Soft" theme. Light mode keeps Linen Sand paper.

| Role (token file)                  | CSS / Tailwind                                     | Job                                                                                            |
| ---------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `canvas`, `chrome`, `toolbar`      | `bg-background`                                    | The window floor                                                                               |
| `sidebar`                          | `bg-sidebar`                                       | Thread list and settings nav. One visible step above the canvas (1.06:1 or more)               |
| `surface`                          | `bg-card`                                          | Cards and panels                                                                               |
| `surfaceRaised`, `surfaceOverlay`  | `bg-surface-raised`, `bg-popover`                  | Hover, menus, dialogs. Step up one level per layer                                             |
| `border`, `input`                  | `border-border`, `border-input`                    | Hairlines and field edges                                                                      |
| `text`, `textMuted`                | `text-foreground`, `text-muted-foreground`         | Body text and secondary text (4.5:1 or more)                                                   |
| `messageAction`                    | `bg-primary`, `text-primary`, `border-primary`     | **Act:** send button, main buttons, active tab underline, active rail icon                     |
| `accent`                           | `bg-state`, `text-state-text`, `stroke-state`      | **State:** switches on, checked boxes, progress rings and bars, Working and Connecting labels  |
| `focus`                            | `ring-ring`                                        | Focus outline. Quiet gray, never red or blue                                                   |
| `series-1`, `series-2` (index.css) | `bg-series-1`, `text-series-2`                     | **Kind:** categories in timelines and charts (teal, violet), plus gray. Pair each with a shape |
| `error*`, `warning*`, `update*`    | `text-error-foreground`, `bg-warning` and siblings | Error rose, warning amber, update blue                                                         |

Rules:

- `text-state-text` is a lighter mix of the state color, so small text stays readable. Never put small text in `text-state`.
- White text on `bg-primary` and `bg-state` must clear 4.5:1. Check with the contrast script in the PR.
- Status chips use a solid fill with white text. Never colored text on a tint (Jake, 2026-11-04).
- Red stays out of state. A red switch reads as "off" or "broken".

### Type

| Token                    | Value                      | Use                             |
| ------------------------ | -------------------------- | ------------------------------- |
| `font-sans`              | Inter Variable (bundled)   | All UI text                     |
| `font-mono`              | System monospace           | Code, IDs, numbers that line up |
| `font-display`           | IBM Plex Sans Condensed    | Large page titles only          |
| `text-5xs` to `text-3xs` | 7 to 10 px                 | Counts in a badge, chart ticks  |
| `text-2xs`               | 11 px                      | Section labels, metadata        |
| `text-xs`, `text-sm`     | 12, 14 px                  | Dense rows and body             |
| Tab labels               | 13 px (`WindowHeader.tsx`) | Window tabs                     |

The CSS stack names Geist and Geist Mono first, but the app does not ship them. A computer with them installed shows them. All other computers show Inter and the system monospace font (Consolas on Windows). Design for what ships.

Weights: 400 body, 500 labels and selected items, 600 titles. Numbers that update or compare use `tabular-nums`.

- **Smallest readable text:** 11 px (`text-2xs`). `text-3xs` and below are for a count inside a badge or a tick on a chart. Move an old 10 px label up when you change its part.
- **Emphasis:** weight up to 600 or a gray step. Keep normal case, normal tracking and upright letters. `tracking-tight` is for titles of 20 px or more.

### Space and radius

- **Space:** 4 px grid (Tailwind spacing). Tight inside a group, wider between groups.
- **Shared insets:** `--sidebar-content-inset`, `--command-content-inset`, `--floating-content-inset`, `--workspace-gutter`.
- **Radius:** `--radius` (8 px) with `rounded-sm` to `rounded-3xl` derived from it. `--control-radius` for controls. Inner radius = outer radius minus the padding between them, 4 px at least.

### Motion

- Micro feedback 150 ms, entrances 240 ms, `--ease-drawer` for things that slide in.
- Hover changes color, never size. Name what moves: `transition-colors`, not `transition-all`.
- Movement uses `opacity` and `transform` only. Loading uses the stepped `animate-skeleton`.
- Stillness comes from the Calm switch. The desktop "Always animate" setting is on by default, so the OS "Animation effects" switch does not stop motion there. A browser still follows `prefers-reduced-motion`. No motion on actions done many times a day.

## Component rules

- **Reuse first:** `apps/web/src/components/ui` (button, switch, checkbox, menu, dialog), then `components/commandCenter/charts.tsx` (ProgressBar, Ring, HalfGauge), then `components/twoState` (rail, window header, tabs). Add a new shared component before you add a one-off.
- **Buttons:** one filled `bg-primary` button per view. A dialog counts as its own view. Others are outline or ghost. Every icon button has an `aria-label` and a tooltip.
- **Switch:** white thumb, `bg-state` track when on, `bg-input` when off.
- **Checkbox:** `bg-state` fill with a `text-state-foreground` check.
- **Progress:** track `muted-foreground/70`, fill `state`, green only at 100 percent.
- **Tabs:** selected tab has a `border-primary` underline and `font-medium` text.
- **Tasks view tabs:** they are saved pages, not sections. The selected one is a filled `bg-accent` pill with an icon. The Tasks page has a large title and wide outer edges, as a database page (Doop `j5SXtTZiDz`).
- **Rail:** the current page icon is `text-primary` on `bg-primary/14`. Other icons are muted and turn white on hover.
- **Settings window:** 72 percent of the window height and 52 percent of its width, with a minimum width of 1248 px or 90 percent of a small window (`AppRouteModal` `size="compact"`). It never goes past the window edge.
- **Settings sidebar:** one icon and one short name per row, both in `text-sidebar-foreground` at rest. Only a gray background marks hover and the open tab (`SidebarMenuButton` `variant="nav"`). Dividers separate the groups, with no visible group titles.
- **Settings pages:** flat rows with a 1 px hairline between them (`SettingsGroup`), and no card border or fill. The label is on the left, the control is on the right. Selects show no box at rest. A helper line shows only when the label is not enough. Titles use `font-sans`.
- **Focus:** a 2 px inset gray ring on every focusable control. On a `bg-primary` button the ring is `primary-foreground` (white), because gray on red measures 1.47:1.
- **Lone field:** a single input on a card (for example the pairing code) uses `strongBorder` (`--color-input-strong`, 3:1 or more against the card). Other fields keep `border-input`.
- **Pareto mark:** a small muted crown (`ParetoMark.tsx`) marks a model on the Pareto line. Icon only: the hover card names the best effort. The same icon marks that level in the effort list. It is a hint, so it never takes a color.
- **Empty and error states:** an empty state teaches and offers one action. An error says what failed and what to do next.

## Tab done checklist

A tab ships only when every line is true. Check each one in the PR.

- [ ] Create, edit and delete work for anything the user owns.
- [ ] Search and filter exist on any list over 20 items.
- [ ] The detail pane never sits empty. It shows a summary or the newest item.
- [ ] The empty state teaches and offers one action.
- [ ] Screenshots pass at 1920x1080 and 1366x768, plus 390 wide when the tab works on phones.
- [ ] Every value comes from tokens. `unslop` finds nothing outside the approved list, then `design-audit` passes.

## Browse component

One shared component for every "long list plus detail" tab: Decisions, Logs, Wiki and Skills. Build it once; never copy the layout.

| Part           | Spec                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| Search         | One field at the top. Filters as you type. `/` focuses it                                                 |
| Filter chips   | One row under search. Solid chips, multi-select, a clear button                                           |
| Group          | Optional group headers with counts, for example by month or type                                          |
| Sort           | One menu: newest, oldest, name, most used                                                                 |
| List           | Dense rows: title, one muted line, a time or count on the right. Keyboard up and down moves the selection |
| Preview        | The right pane shows the selected item with its actions (open, edit, delete)                              |
| Nothing picked | The preview shows a summary: totals, the newest items and one suggested action. Never a blank pane        |
| States         | Loading skeleton shaped like rows, an empty state with one action, an error with retry                    |
| Narrow         | Under 1024 px the preview opens over the list, with a back button                                         |

## Rail groups

The rail groups tabs by job. Each tab has one job. [`railItems.ts`](./apps/web/src/components/twoState/railItems.ts) gives each item its group, in this order.

| Group         | Tab                             | Its one job                                            |
| ------------- | ------------------------------- | ------------------------------------------------------ |
| Main          | Chat                            | Talk with Leonidas and run agents                      |
| Main          | Command Center                  | See everything at a glance, jump anywhere              |
| Work          | Today                           | Plan and run the day                                   |
| Work          | Notifications                   | What changed or needs action, plus toasts              |
| Work          | Tasks                           | What to do                                             |
| Work          | Projects                        | Projects and their files. The AIOS is the Home project |
| Brain         | Memory                          | What Leonidas knows (Browse plus brain map)            |
| Brain         | Skills                          | Open, edit, create and switch skills                   |
| Brain         | Agents (Subagents plus Helpers) | Build your agent team, see every run                   |
| Brain         | Automations                     | See and control everything that runs alone             |
| Brain         | Words                           | Practice the hard words opened in chat                 |
| Create        | Scribe                          | Dictation and rewrite                                  |
| Create        | Meetings                        | Record, read and share calls                           |
| Create        | Images                          | Make pictures locally                                  |
| Create        | Attachments                     | Every upload and agent output                          |
| Business only | Team, Marketing, Content        | Business workspace tabs                                |
| Builder only  | Developer                       | Git, pull requests, terminals                          |
| Bottom        | Usage, Settings                 |                                                        |

Labels are one plain word. Command Center and Leonidas Chat are the exceptions. Business tabs follow the workspace template flag; Developer follows the builder flag.

- **Wide rail with headings (Doop `pyoMQvsNmv`):** each tab is an icon with its name beside it. It is 200 px wide by default. Drag its right edge to set the width from 176 to 360 px. Double click the edge to reset it, or focus it and press the arrow keys (8 px a step). The app remembers the width. The workspace picker is on top. Chat and Command Center always show. Every other group has a heading that opens and closes it. Work and Create start open. Brain, Business and Builder start closed. The app remembers each choice. A closed group still shows the current page and Notifications with a count.
- **Chat panel pins:** the Chat page shows New chat, then the pinned tabs. Defaults: Tasks, Projects, Agents. A pin adds a tab to this list and never removes it from the rail. Pin or unpin by right-click on a rail tab, by the checkboxes in Edit tabs (in the More menu), or by the unpin button on a row. Chat cannot be pinned.
- **Main column (Doop `QiHL6OYY48`, only while the Project chat switch in Labs is on):** one column, 264 px wide by default, takes the place of the rail and of the chat list on every page. Order: New chat, New project, the pinned tabs, More, Projects, Chats, profile menu. Drag its right edge to set the width.
  - **Top (Doop `AsUrPerv9Q`):** the menu button, Back and Forward, search, and the button that hides the column. Back and Forward turn off when there is no page to go to. The menu button opens File, Edit, View and the other menus. The menu bar starts hidden: Alt, View and Settings show it. While the column is hidden, one button at the top left brings it back, and page headers make room for it. `Ctrl+B` does the same.
  - **One count:** Notifications holds it, in the column or in the phone tab bar. No bell at the top right, no "need you" in the bottom bar.
  - **Pins:** Command Center, Notifications and Tasks at first. The computer keeps the choice (`pinnedTabs`), so a phone shows the same pins. More (Doop `ksI8885hpq`) lists every other tab in its group and ends with Change pinned tabs. Usage and Settings are in the profile menu.
  - **Projects:** icon, name and an amber dot when the project waits on the user. Five show first. A right click opens New chat, Settings, Rename and Delete.
  - **Chats:** the full chat list sits under Projects, with search, filters, date groups and the archive. It uses the same rows as the classic sidebar: title, project, branch, pull request, state, time and account. Never cap it or cut a row to its title.
  - **Window drag:** only the top bar moves the window. A drag area over the column takes the clicks of the chat rows.
  - **Profile menu (Doop `233XSijUPv`):** workspaces, Settings, Usage, Help and feedback. The round Help button does not show with this column.
  - **Phone menu (Doop `dXYD4qluGG`):** the same column in the drawer, without the tabs that the bottom bar holds.
- **Projects page (Doop `2X2qxa0qKa`, same switch):** one flat row for each project: icon, name, what waits or runs, and the last activity. The row opens the Project chat. A project that waits on the user comes first, then the newest activity. More than 20 projects get a search field and "Show more".
- **New project window (Doop `9vHSLbfqNj`, same switch):** what the user wants to make, and a name that follows the text until the user types one. The folder shows in a tooltip. "Open a folder" and "Use a Git link" go to their step in the palette and take the text along. The text waits in the message box of the new chat.
- **Project settings window (Doop `hucH5eCMkV`, same switch):** Name with the icon, Folder, Start in and Delete project, in one short window. It opens from a right click on the project, the gear in the Project chat, and the Projects page. On a phone it opens from the chat title menu and the Projects page. Delete asks inside the window. The folder stays on disk.
- **Project Chat screen (Doop `LHaCdfWXFP`, same switch):** the header names the project. The side panel starts open at 360 px with the Work tab, which ends with the cost. A helper opens beside this chat and takes the place of the side panel; its request then shows only in the helper. A narrow window opens the helper alone. A request that waits has one card, at the end of the chat, and the Work view links to it.
- **Review and merge (Doop `PrLq0BcJ9v`, same switch):** a finished helper with an open pull request shows one row above its message box: the size of the change, "Review changes", and the one next step (merge, mark ready, or ask the helper to fix checks or conflicts). A merge asks once more. In a pane under 840 px the side panel lies over the chat.
- **Helper brief (Doop `07YAyELlUe`, same switch):** what the Project chat sends to a helper never looks like a message of the user. The first brief is a plain card: the goal always shows, and Context, Limits and Done when fold. It starts open on a desktop and folded on a phone. A later message is a plain card with the name Project Chat.
- **Bottom:** Usage and Settings stay fixed, with their names.
- **Narrow window (under 728 px):** the rail becomes a drawer with names beside the icons and group names. The drawer is not a user setting.
- A long rail scrolls. The list fades at each edge that has more rows out of view (3 rem deep). The workspace picker and Usage and Settings stay fixed.

## Commands and background work

Doop frames: `Z-LrgZ-zmn` (above the message box) and `hlBLAvetlT` (chat list).

- **Plain words first:** a command shows as what it does, such as "Run tests". The agent's own description wins. Without one, `describeCommand` names it from the shell text. The raw command shows on hover, or on a click with its output. A permission request always shows the raw command.
- **One row for each command:** label, how far it is, elapsed time and Stop. A count in the output ("40 of 200") draws the bar. After 3 minutes with no change the row says "No new output for 3m". A service says "Stays on until you stop it".
- **Chat state:** a chat with a live command shows Waiting, its time and what it waits for, and it sits in the Working group. A service command does not hold a chat.
- **Updates:** an automatic restart waits for live commands. The update button says "Update waits" and lists them, with "Restart now" beside the list. After a local build applies, the same slim "Updated to" bar as a release says "Local build updated". Its "What's new" lists the changes of that update first.

## Chat details panel

One card holds **Run**, **Context** and **Limits**, in that order. `Ctrl+Shift+B` (`threadPanel.toggle`) shows or hides it. It opens by default. Decision record: ADR 0100 in the Leonidas AIOS. Doop frames: `dBl8_4S-Tq` (the built 1440 screen) and `eQT4quJsfT` (new chat plus panel at 1280, and the Limits-hidden state). Further down, **Tasks** lists every task card the chat works on or filed, then its background work. A sidebar chat row shows no task.

- **Placement:** the card sits inline at the top right while the chat keeps at least 480 px beside it (`threadDetailsCardLayout.ts`). With less room it becomes a popover that stays closed until the user opens it. A popover may cover the chat, like a menu.
- **One chat axis:** the header title, the timeline and the composer share one centre line, in the space left of the card (`chatCanvasLayout.ts`). At 1024 px with both sidebars open, the header buttons need 224 px, so the title may shift 24 px. That is the designed fallback.
- **Density:** a short card folds Context to one line first, then trims Run. Limits never folds by itself. The user folds it with the chevron, and the choice is saved (`usageOverlayEnabled`). Do not add an automatic Limits fold.
- **Limits ledger:** columns are Account, 5-hour and Weekly. Extra windows are sub-rows under their account. Each row keeps a 24 px slot for the reset chip on the name line, so chips line up in one column. A blue dot marks the account this chat uses, with the text "Active" for screen readers.
- **This chat line:** under the ledger, one muted line reads "This chat used 38% of 5-hour · 4% of weekly" for the account the chat runs on. "up to" shows when another chat or device may share the points. It is hidden when the chat has no readings, and it never folds on its own. It reads the server log in `ChatQuotaLog.ts` through `server.getChatQuota`.
- **Context:** the card shows the model, its effort, a ring and a segmented bar. On a new chat it shows the model the composer will send with, not the project default.
- **Targets and tokens:** icon buttons are at least 24 by 24 px. Status chips use a solid fill. No colored `border-left` thicker than 1 px. No hex in components.
- **New chat hero:** the red helmet at 60 percent, a time-of-day greeting with the project picker, and slow red dots. Jake's pick (Doop `MJ2ukUgbs-`) is dots only, with no haze. The dots have soft edges, show behind every chat (half strength behind an active chat) and always drift: Jake chose that they ignore `prefers-reduced-motion`, the one exception to the motion rule above. The Calm motion setting still freezes them. The helmet glow is 406 px wide and fades out from the helmet. The question line sits 24 px above the composer.
- **Snowfall theme:** the holiday theme swaps the red dots for falling snow under the same motion rules. Flakes are few, small and crisp, never large and blurred. Thin static snow rests on the helmet, the message box, the chat search and the details card (`data-snow-cap`), and follows their corner radius. Text never carries snow. Keep it to these edges. The message box has one strip, never the rows stacked above it. Snow on rows, bubbles or buttons is too much. Other themes never show snow. It is the default for a user who never picked a theme until January 1, 2027 (`holidayTheme.ts`).

## Usage Quota tab

Jake's pick: Doop `9S7bhAMQ5E` (A, one ranked table of chats). The **Quota** tab sits after Cost, Text used and Limits on the Usage page. It has no shortcut key.

- **Table:** columns are Chat (title, project), Account (name, plan chip), 5-hour, Weekly and Last active. Rows are sorted by weekly points, then 5-hour points. Eight rows show first, then "Show all".
- **Units:** both columns are percent of one limit, so a chat that used two 5-hour windows reads 200%. Bars scale to the largest row on screen. Points of different accounts do not add up, so the footnote says so.
- **Shared mark:** a hollow `warning-foreground` ring before the figure means another chat or device may share the points. Screen readers get "Up to".
- **Range:** only 24h, 7d and 30d work, because readings are kept 30 days. The other presets are disabled. A saved 90d or short range falls back to 7d.
- **Empty and error:** "No quota readings in this period" teaches what creates readings. A failed read says to try Refresh. A chat the app no longer lists keeps its row as "Chat no longer in the list".
- **Narrow windows:** the table scrolls sideways inside its card from 44 rem down. The page itself never scrolls sideways.

## Doop workflow

Every visible change follows the Doop reference. Reuse an approved frame for small edits.
Follow the [design review limits](../../.agents/skills/design/references/design-build/references/review-budget.md) (in the operator AIOS) across all design skills.

1. **Capture.** The agent inspects the live screen and reuses the relevant frame in the "Leonidas app" Doop canvas, on the page for its surface (Composer, Model picker, Command Center). Page 1, "Design system", holds the tokens and the theme. Frames are `<Surface> · <state>` and layers are `<Role> · <label>` (the doop skill, "Naming").
2. **Design.** Reuse the approved frame for a small edit. For an unresolved layout, compare two directions. Add a third only when asked.
3. **Jake chooses when needed.** Existing approval covers an unchanged design. Apply feedback to the same frames and keep review images local.
4. **Record.** The agent saves Jake's words (Doop `save_decision`, the task card), moves rejected frames to `Archive` (never deletes them) and renames the pick `<surface> · your pick`.
5. **Build.** The agent builds the approved frame with tokens and shared components, never with copied inline styles.
6. **Prove.** `design-audit` passes from three local viewport captures. These do not create new Doop frames. Update the chosen frame once with the built screen.

How-to for each step: the `doop` and `design-build` skills.
