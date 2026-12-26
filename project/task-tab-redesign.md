# Tasks Tab Redesign Specification

Status (2026-12-26): Table is built and signed off (2026-12-22). Open modes, the create flow, property rows, undo, column resize and move, and narrow-column truncation are on main. Live agent steps and manual row order are approved for the local build. Next: custom properties per ADR-0112, then the Board, List, Calendar and Needs you views. The task card map tracks the rest.

## 1. Doop Canvas and Frame Links

Canvas: [Leonidas app](https://doop.design/c/B6wLKwpAtC) (page `Tasks`, id `5M6mw0zx3b`).
Canvas audit: `python -I .agents/skills/doop/scripts/audit_canvas.py B6wLKwpAtC` passed with `0 violations` across `27 pages, 206 frames`.

### Redesign Frames (17)

| #   | Frame                                                           | Direct Link                                       |
| --- | --------------------------------------------------------------- | ------------------------------------------------- |
| 1   | `Tasks · Direction A Full-bleed Notion table (1440)`            | https://doop.design/c/B6wLKwpAtC?frame=h8S1ivdKbw |
| 2   | `Tasks · Direction B Collapsible scope rail (1440)`             | https://doop.design/c/B6wLKwpAtC?frame=a0bZNnTAk6 |
| 3   | `Tasks · Table view light theme (1440)`                         | https://doop.design/c/B6wLKwpAtC?frame=0in0TFo6eD |
| 4   | `Tasks · Board view (1440)`                                     | https://doop.design/c/B6wLKwpAtC?frame=5qTw8LOo7w |
| 5   | `Tasks · List view (1440)`                                      | https://doop.design/c/B6wLKwpAtC?frame=msAGna846c |
| 6   | `Tasks · Calendar view (1440)`                                  | https://doop.design/c/B6wLKwpAtC?frame=90KOsvvYmO |
| 7   | `Tasks · Controls filter sort group and property editor (1440)` | https://doop.design/c/B6wLKwpAtC?frame=pgaEOJ1U7V |
| 8   | `Tasks · Row peek side panel (1440)`                            | https://doop.design/c/B6wLKwpAtC?frame=UHinErtjHX |
| 9   | `Tasks · Full card page (1440)`                                 | https://doop.design/c/B6wLKwpAtC?frame=3sGhHPx1-a |
| 10  | `Tasks · Create flow bulk select and command palette (1440)`    | https://doop.design/c/B6wLKwpAtC?frame=AenLwAOhSU |
| 11  | `Tasks · Keyboard map and focus states (1440)`                  | https://doop.design/c/B6wLKwpAtC?frame=BCIHrMuqYM |
| 12  | `Tasks · States empty first-run loading error offline (1440)`   | https://doop.design/c/B6wLKwpAtC?frame=Lfhw0PtHPo |
| 13  | `Tasks · Claimed by agent and 500 cards scale (1440)`           | https://doop.design/c/B6wLKwpAtC?frame=GecvhAZ-KU |
| 14  | `Tasks · Tablet layout (728)`                                   | https://doop.design/c/B6wLKwpAtC?frame=fCjt-STI_g |
| 15  | `Tasks · Phone layout and views (390)`                          | https://doop.design/c/B6wLKwpAtC?frame=97_xJVvjbc |
| 16  | `Tasks · Chat TaskBar entry point (1440)`                       | https://doop.design/c/B6wLKwpAtC?frame=pBPCrVH_0h |
| 17  | `Tasks · Motion spec (1440)`                                    | https://doop.design/c/B6wLKwpAtC?frame=Hdo_lwHiNQ |

### Reusable Components Created (8 on `Components` Page)

| Component         | Frame ID     | Mapped Code Target                                    |
| ----------------- | ------------ | ----------------------------------------------------- |
| `TaskStatusChip`  | `Z2rS8w1WkA` | `apps/web/src/components/taskBoard/TaskBadges.tsx`    |
| `TaskPriorityTag` | `14jfLYWxBJ` | `apps/web/src/components/taskBoard/TaskBadges.tsx`    |
| `TaskViewTab`     | `7nsrdl8W0X` | `apps/web/src/components/taskBoard/TaskViewTabs.tsx`  |
| `TaskFilterPill`  | `uHNNcb7Iq_` | `apps/web/src/components/taskBoard/TaskFilterBar.tsx` |
| `TaskGateMeter`   | `DMQ_YsU_Tx` | `apps/web/src/components/taskBoard/TaskBadges.tsx`    |
| `TaskTableRow`    | `I5np0H2DFX` | `apps/web/src/components/taskBoard/TaskDataGrid.tsx`  |
| `TaskBoardCard`   | `q0gkT9IGSG` | `apps/web/src/components/taskBoard/TaskKanban.tsx`    |
| `TaskBarStrip`    | `iN0G2hT21y` | `apps/web/src/components/chat/TaskBar.tsx`            |

## 2. Live Audit Weak Points (1440, 728, 390 px, Dark Graphite and Light Linen Sand)

Captured live at `http://127.0.0.1:3773/tasks` (630 open tasks) across 6 viewports and themes.

1. **Fake Table view (P0):** The view label says `Table`, but `TaskList.tsx` renders a flat `<div role="list">` with no column headers, column sorting, resizing, visibility toggle, or inline cell edits.
2. **Title starvation and uneven badges (P0):** Priority and flag pills (`Critical`, `Stale`, `No gates`, `Shared`) sit inside the title cell. Titles clip to 18 to 24 characters at 1440 px, and badges break vertical alignment.
3. **Header crush at 728 px and 390 px (P0):** The long open-task cap alert text collides in the header. The title `Tasks` crushes to `T.` at 728 px and to `1` (clipped `T`) at 390 px.
4. **Badge token violation (P0/P1):** Live status, overdue, and stale chips use colored text on translucent fills instead of `DESIGN.md` solid fills with white text. Contrast drops in Linen Sand light mode.
5. **Toolbar crowding and toast overlap (P1):** Nine controls wrap awkwardly at 728 px. Update and approval popovers cover right-side controls and top rows at 728 px and 390 px.
6. **Permanent inner project rail bloat (P1):** A fixed 210 px project rail sits beside the 64 px app rail (274 px total chrome). It lists 15 projects, empty `0/50` rows, and duplicate `No project` and `No Project` entries.
7. **Responsive metadata loss (P1):** At 728 px, Project, Due, and Gates disappear. At 390 px, Status, Priority, Project, and Gates disappear, leaving only a clipped title and one overdue pill.
8. **Pinned Quick-Add noise (P1):** A 48 px Quick-Add bar and raw native `<input type="date">` stay permanently pinned above rows.
9. **Missing Notion views and weak edge states (P1):** There is no Calendar view, no saved views, no full-page card mode, and no keyboard shortcut map or WCAG 2.1.4 single-key toggle. Loading uses a spinner that causes layout shift, `stale_revision` shows a generic toast, and offline mode has no queued-edit banner.

## 3. Chosen Direction (Direction A vs Direction B)

**Chosen direction:** Direction A (`Full-bleed Notion table`, frame `h8S1ivdKbw`).

**Why Direction A wins over Direction B (`a0bZNnTAk6`):**

- Reclaims 196 to 210 px of horizontal width inside the main canvas.
- Lets task titles display 55 to 65 characters cleanly while keeping all 7 typed columns aligned (`Title`, `Status`, `Priority`, `Project`, `Owner`, `Due`, `Gates`).
- Moves project scope to a compact header dropdown (`All projects v`) with zero duplicate `No project` buckets.
- Places saved views as Notion tabs across the top (`All open`, `Today`, `In review`, `My work`, `Release 0.13`, `+ New view`).
- Compresses the open-task cap warning into a single solid red pill (`Cap: 2 over`) that opens the approved cap popover (`VUwAPpiU6x`). This stops header crush at 728 px and 390 px.
- Keeps Direction B on the Doop canvas for side-by-side comparison.

## 4. Contract Field Gaps (`packages/contracts/src/taskBoard.ts`)

Every field below was checked against `packages/contracts/src/taskBoard.ts`. No field is invented silently in Phase 1.

| Capability                 | Current Contract State                                                                                                                       | Gap                                                                                                            | Target Phase                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Saved views                | Single local `TasksPrefs` only                                                                                                               | No RPC or schema for named views (`filters`, `sorts`, `groupBy`, `visibleColumns`, `columnWidths`, `viewType`) | Phase 2                          |
| Structured Done-when gates | `checklist: { done, total }` plus markdown parsing                                                                                           | No structured `gates: Array<{ index, text, done }>` or gate edit/reorder RPC                                   | Phase 2                          |
| Writable card body fields  | `TaskBoardCardUpdateInput` updates `title`, `status`, `priority`, `projectSlug`, `due`, `milestone`, `effort`, `assignee`, `labels`, `check` | `description`, `energy`, `verify`, `startFiles`, `blockedBy`, and `kind` are read-only in update schema        | Phase 2                          |
| Rich bulk edits            | `TaskBoardChange` supports `status`, `priority`, `projectSlug`                                                                               | No bulk edit for `due`, `assignee`, `labels`, `milestone`, or `effort`                                         | Phase 2                          |
| AIOS frontmatter workflow  | Not projected on `TaskBoardTask`                                                                                                             | Missing `lane`, `autonomous`, `bounces`, `scope`, `retired_date`, `retired_reason`                             | Phase 2                          |
| Linked chat summaries      | `threadIds: string[]` only                                                                                                                   | No chat title, model, or live running status on task row (UI joins store in Phase 1)                           | Phase 1 join, Phase 2 projection |
| Offline mutation queue     | Only `sharedSync` exists for GitHub board sync                                                                                               | No local offline mutation queue and retry contract                                                             | Phase 2                          |
| Multi-day Calendar spans   | Single `due` (`YYYY-MM-DD`) field                                                                                                            | No `startDate` or `scheduledAt` field                                                                          | Phase 3                          |
| Custom user properties     | Fixed schema only                                                                                                                            | No schema for user-defined columns in Property Editor                                                          | Phase 3                          |
| Card deletion              | None by design                                                                                                                               | `Retired Task` (ADR-0055) replaces delete                                                                      | By design                        |

## 5. Design Audit Verdicts and Nielsen Scores

Every main frame passed visual inspection on Doop renders after fixing 8 first-pass visual defects (bare inline SVG sizing in 4 frames, calendar flex truncation, keyboard specimen clipping, 500-card header scrollbar overlap, and tablet column header alignment).

| Frame                                                 | Verdict | Nielsen Score | Notes                                                                         |
| ----------------------------------------------------- | ------- | ------------- | ----------------------------------------------------------------------------- |
| `h8S1ivdKbw` Direction A Dark Table (1440)            | PASS    | 38 / 40       | 0 P0, 0 P1. Full 7-column alignment and clean title width.                    |
| `0in0TFo6eD` Light Linen Sand Table (1440)            | PASS    | 38 / 40       | Solid-fill chips meet >= 4.8:1 AA contrast on `#F7F4EE`.                      |
| `a0bZNnTAk6` Direction B Scope Rail (1440)            | PASS    | 35 / 40       | Valid fallback, loses 3 points on horizontal space efficiency.                |
| `5qTw8LOo7w` Board View (1440)                        | PASS    | 37 / 40       | 5 columns, WIP `3/3` limit indicator, drag insertion line, focus ring.        |
| `msAGna846c` List View (1440)                         | PASS    | 37 / 40       | Compact grouped single-line triage layout.                                    |
| `90KOsvvYmO` Calendar View (1440)                     | PASS    | 36 / 40       | Month grid plus `No due date` scheduling tray. Multi-day spans in Phase 3.    |
| `pgaEOJ1U7V` Controls and Property Editor (1440)      | PASS    | 37 / 40       | Filter builder, Sort and Group, Saved views, Property drawer.                 |
| `UHinErtjHX` Row Peek Side Panel (1440)               | PASS    | 39 / 40       | 468 px drawer with live Task presence, gates, notes, Task ledger.             |
| `3sGhHPx1-a` Full Card Page (1440)                    | PASS    | 39 / 40       | 2-column property grid, gates, Start files, Verify command, linked chats.     |
| `AenLwAOhSU` Create, Bulk, Command Palette (1440)     | PASS    | 38 / 40       | Clean modal, floating bulk bar with Undo, command actions.                    |
| `BCIHrMuqYM` Keyboard Map and Focus States (1440)     | PASS    | 38 / 40       | 16 shortcuts, WCAG 2.1.4 single-key toggle, 4 focus ring specimens.           |
| `Lfhw0PtHPo` Edge States Matrix (1440)                | PASS    | 38 / 40       | Empty, First run, 0-CLS skeleton, Error retry, Offline queue, Stale conflict. |
| `GecvhAZ-KU` Agent Presence and 500-Card Scale (1440) | PASS    | 38 / 40       | Live agent banner, 512 virtualized rows, long/short title stress tests.       |
| `fCjt-STI_g` Tablet Layout (728)                      | PASS    | 38 / 40       | Zero header crush, aligned 5-column table, horizontal column hint.            |
| `97_xJVvjbc` Phone Layout and Views (390)             | PASS    | 38 / 40       | 52 px header, full card metadata preserved, Vaul sheet peek preview.          |
| `pBPCrVH_0h` Chat TaskBar Entry Point (1440)          | PASS    | 38 / 40       | Desktop and 390 px states match Tasks tokens and open side peek.              |
| `Hdo_lwHiNQ` Motion Spec (1440)                       | PASS    | 38 / 40       | GPU-only motion table, reduced-motion rule, 0 ms stillness list.              |

## 6. Motion Spec Summary (`Hdo_lwHiNQ`)

**Animates (GPU-only `transform` and `opacity`, interruptible, exit faster than enter):**

- Row peek side panel: `translateX(24px) -> 0`, `200 ms` enter, `150 ms` exit, `cubic-bezier(0.32, 0.72, 0, 1)` (the app's shared `ease-drawer` curve, chosen 2026-12-12).
- Popovers and menus (Filter, Sort, Group, Scope, Cap): `scale(0.96) + opacity`, origin at trigger, `140 ms` enter, `100 ms` exit.
- Board drag and drop and Vaul mobile sheet: 1:1 pointer tracking during drag, velocity-matched spring settle on release.
- Bulk action bar: `translateY(12px) + opacity`, `160 ms` enter, `120 ms` exit.
- Primary button press: `scale(0.98)` on active (`80 ms`).

**Stays Still (0 ms, instant for high-frequency actions):**

- Keyboard row navigation (`J`, `K`, arrow keys), focus rings, and row selection checkboxes.
- Table column sorting, view tab switches (`Table`, `Board`, `List`, `Calendar`), filter/search row filtering, and virtualized scrolling.
- Inline cell text edits, Done-when gate checkbox toggles, and status chip updates.

**Reduced motion (`prefers-reduced-motion: reduce`):**

- All translation and scale transitions become `100 ms` opacity crossfades or `0 ms` instant switches. No continuous pulses or bouncing dots.

## 7. Complete Design, UI, and Motion Skill Log

Every design, UI, visual, copy, and motion skill in `.agents/skills` and parent AIOS `.agents/skills`, plus `reui-design`:

| Skill                          | Status         | How Used or Why Not Applicable                                                                                                           |
| ------------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `doop`                         | Used           | Created 8 reusable components and 17 token-pure frames on canvas `B6wLKwpAtC`, verified with `audit_canvas.py` (`0 violations`).         |
| `design`                       | Used           | Guided layout hierarchy, Graphite and Linen Sand token purity, typography, and view ergonomics.                                          |
| `design-audit`                 | Used           | Audited live screens at 1440/728/390 px and scored all 17 Doop frames across 2 visual render passes.                                     |
| `grill-with-docs`              | Used           | Logged decisions, contract facts, and `CONTEXT.md` canonical terms in `logs/grill-sessions/2026-12-02-tasks-tab-redesign.md`.            |
| `grilling`                     | Used           | Resolved direction choice, cap alert compression, responsive metadata, and contract scope boundaries.                                    |
| `domain-modeling`              | Used           | Locked canonical terms (`Task`, `Done-when gate`, `Task ledger`, `Task presence`, `Retired Task`).                                       |
| `reui-design`                  | Used           | Checked free public registry specs (`data-grid.json`, `kanban.json`) for component structure. ReUI MCP server is absent in this harness. |
| `accessibility`                | Used           | Verified WCAG 2.2 AA contrast on dark and light themes, visible focus rings (2.4.7, 2.4.11), and WCAG 2.1.4 single-key shortcut toggle.  |
| `ux-copy`                      | Used           | Wrote clear 1-label controls, action-led empty states, and recovery prompts for error, offline, and stale conflicts.                     |
| `asd-ste100`                   | Used           | Wrote all report prose, frame copy, and task cards in short active Simplified Technical English with zero em dashes.                     |
| `apple-design`                 | Used           | Specified 1:1 pointer tracking, velocity-matched release springs, and interruptible panel transitions.                                   |
| `emil-design-eng`              | Used           | Applied trigger-origin popover scaling, crisp 100 to 200 ms timing curves, and `0.98` active press feedback.                             |
| `animate`                      | Used           | Restricted all animations to `transform` and `opacity` with faster exits than enters.                                                    |
| `choreograph`                  | Used           | Specified parallel transitions for panel and backdrop with zero artificial stagger.                                                      |
| `remove-animations`            | Used           | Defined the 0 ms stillness list for high-frequency triage actions (keyboard nav, sorting, filters, inline edits).                        |
| `break-ui`                     | Used           | Stress-tested frame `GecvhAZ-KU` with 512 open rows, 95-char titles, hyphenated owners, 44-day overdue dates, and 2-word titles.         |
| `fix-layout-shift`             | Used           | Locked 40 px skeleton row heights, fixed column tracks, and `tabular-nums` for zero layout shift.                                        |
| `mobile-native`                | Used           | Designed 390 px touch targets (`>= 44 px`), bottom nav safe area, and full card metadata without hover reliance.                         |
| `gestures`                     | Used           | Specified Vaul mobile bottom-sheet drag handle and snap points on frame `97_xJVvjbc`.                                                    |
| `idea-to-ship`                 | Used           | Enforced the design-approval gate before writing any app code.                                                                           |
| `review-screen`                | Used           | Checked token purity, contrast, and complete edge states across all 17 frames.                                                           |
| `de-emdash`                    | Used           | Verified zero U+2014 characters across all frames, report text, and task cards.                                                          |
| `animation-performance`        | Not applicable | Profiles runtime CSS/JS frame drops in built app code. no app code is written in this design-only pass.                                  |
| `animation-vocabulary`         | Not applicable | Reference catalog for building runtime motion code. motion spec is captured on Doop frame `Hdo_lwHiNQ`.                                  |
| `find-animation-opportunities` | Not applicable | Scans existing built components for motion upgrades. this pass designs new screens on Doop.                                              |
| `improve-animations`           | Not applicable | Edits existing runtime animation code. no app code is written before design approval.                                                    |
| `review-animations`            | Not applicable | Reviews implemented animation diffs. reserved for Phase 3 build verification.                                                            |
| `learn-taste`                  | Not applicable | Records user corrections after design review. no user design feedback has been given yet.                                                |
| `felt-avatars`                 | Not applicable | Generates felt character images via ComfyUI. Tasks tab uses clean model/owner badges without portraits.                                  |
| `leonidas-canvas`              | Not applicable | Publishes standalone chat HTML canvases. target artifact here is the Doop canvas `B6wLKwpAtC`.                                           |
| `ios-hig-design`               | Not applicable | Targets native iOS/SwiftUI apps. this redesign targets the web and responsive Tasks tab.                                                 |
| `react-native-best-practices`  | Not applicable | Targets Expo/React Native code (`apps/mobile`). no native mobile code is written here.                                                   |
| `vercel-react-native-skills`   | Not applicable | Targets React Native UI implementation. out of scope for this web Doop design pass.                                                      |
| `test-t3-mobile`               | Not applicable | Runs native device verification in Expo. this pass audited the web preview and Doop frames.                                              |
| `test-t3-app`                  | Not applicable | Used live preview tools directly for read-only audit screenshots. full interactive test script runs in Phase 1 build.                    |
| `vercel-react-best-practices`  | Not applicable | Audits React runtime code patterns. no React code is written before design approval.                                                     |
| `copywriting`                  | Not applicable | Writes marketing landing pages and sales copy, not in-app database controls.                                                             |
| `cro`                          | Not applicable | Optimizes signup and funnel conversion. Tasks tab is an internal productivity workspace.                                                 |
| `ad-creative`                  | Not applicable | Creates paid ad assets. unrelated to app UI design.                                                                                      |
| `brandkit`                     | Not applicable | Builds external brand identity kits. Leonidas tokens already live in `DESIGN.md` and `themePalettes.ts`.                                 |
| `brand-icons`                  | Not applicable | Exports external brand icon packs. Doop frames use inline Lucide-style icons.                                                            |
| `image-prompt-craft`           | Not applicable | Crafts generative image prompts. Tasks tab uses no generated imagery.                                                                    |
| `archify`                      | Not applicable | Generates system architecture SVG diagrams. Doop frames capture UI screens directly.                                                     |
| `prototype`                    | Not applicable | Builds throwaway code prototypes. Doop frames are the requested design deliverable.                                                      |
| `pwa-development`              | Not applicable | Writes service worker caching code. offline state is designed visually on `Lfhw0PtHPo`.                                                  |
| `component-audit`              | Not applicable | Audits AIOS markdown and skill files rather than application UI screens.                                                                 |
| `roast`                        | Not applicable | Informal harsh critique mode. structured `design-audit` rubric was required instead.                                                     |
| `humanizer`                    | Not applicable | Rewrites casual editorial prose. `asd-ste100` governs all Leonidas technical text.                                                       |
| `technical-writing`            | Not applicable | Covered by `asd-ste100` and `ux-copy` for this spec and UI microcopy.                                                                    |

## 8. Three-Phase Build Plan

### Phase 1: Core Notion Data Grid, Views, Side Peek, and Responsive Fixes (Current Contract)

- Build Direction A full-bleed shell: 48 px header, project scope picker, solid red cap badge opening the existing cap popover (`VUwAPpiU6x`), Notion view tabs (local presets), and single-row Filter, Sort, Group, and Properties toolbar.
- Replace flat `TaskList.tsx` with virtualized `@reui/data-grid` (`Table`), `@reui/kanban` (`Board`), compact `List`, and `Calendar` (by `due` plus unscheduled tray).
- Support inline edits for all contract-writable fields (`title`, `status`, `priority`, `projectSlug`, `due`, `milestone`, `effort`, `assignee`, `labels`, `check`).
- Build 468 px Side Peek, Full Card Page, Create modal, Bulk Select bar (`status`, `priority`, `projectSlug`, Retire + Undo), Command Palette entries, Keyboard map with WCAG 2.1.4 single-key toggle, solid-fill `DESIGN.md` badges, and zero-CLS 40 px skeleton.
- Fix 728 px tablet and 390 px phone layouts (preserve card metadata, Vaul bottom sheet peek) and align Chat `TaskBar` open-peek handoff.

### Phase 2: Contract Extensions, Saved Views, Structured Gates, Rich Bulk, and Conflict Recovery

- Extend `packages/contracts/src/taskBoard.ts` and server RPCs for persisted saved views, structured `gates` array with add/edit/reorder, writable `description`/`energy`/`verify`/`startFiles`/`blockedBy`, rich bulk edits (`due`, `assignee`, `labels`, `milestone`, `effort`), and AIOS workflow fields (`lane`, `autonomous`, `bounces`).
- Project linked chat title, model, and live running status onto `TaskBoardTask`.
- Ship explicit `stale_revision` diff/reload conflict recovery UI and offline queued-edit banner with automatic retry.

### Phase 3: Calendar Spans, Custom Properties, Motion Polish, and 500-Card Scale Gate

- Add optional `startDate` and `scheduledAt` fields for multi-day Calendar bars and drag-to-resize scheduling.
- Add user-defined custom typed properties in the Property Editor drawer.
- Implement the full GPU-only motion spec (`Hdo_lwHiNQ`), verify `prefers-reduced-motion` across every transition, and pass `performance-gate` with measured before/after frame times and memory at 500+ open cards.
