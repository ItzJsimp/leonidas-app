# Design audit: Settings, before the redesign

Verdict: FAIL (0 P0, 6 P1) · Heuristics 25/40 · Settings (all tabs, shell) · judged against [DESIGN.md](../../../DESIGN.md) and AGENTS rule 26 (layout over helper text)

- **Surface:** Settings dialog over the app. Mode: Operate. Users open it rarely, so they must find a row fast without memory.
- **Evidence:** first-run isolated dev build (no AIOS, no AI sign-ins), 2026-12-21. [General at 1280 px](./evidence/2026-12-21-general-1280.png), [Message box at 1024 px](./evidence/2026-12-21-message-box-1024.png), [Settings list at 390 px](./evidence/2026-12-21-settings-list-390.png). The browser panel caps the desktop capture at 1280 x 800.
- **Measured:** 24 sidebar rows on a new install (21 tabs and 3 help actions). The phone list is 1,333 px tall (1.6 screens). Message box has 13 helper texts over 20 characters. General scrolls to 1,845 px.

## Findings, worst first

1. **P1 · Sidebar** (`apps/web/src/components/settings/settingsSearch.ts:115`). Problem: 24 entries, so Maintenance, Labs, About and Archived chats sit below the fold at 800 px. In plain English: you must scroll the menu to find half the tabs, and you cannot remember where things live. Fix: the 12-tab map in [README.md](./README.md).
2. **P1 · Sidebar groups** (phone capture, below "Connections"). Problem: the last group has no heading, so Task limits, Maintenance, Labs and About read as part of Connections. In plain English: the menu says Task limits is a connection setting. Fix: every group gets a heading, or one System tab holds them.
3. **P1 · General** (General capture, "Organization"). Problem: one section mixes project order, time format, two confirmations, step updates and retro. In plain English: the section name does not tell you what is inside. Fix: move rows to the tab that names their object (Chats, Appearance).
4. **P1 · Message box** (Message box capture, Auto-pick model). Problem: a 5-line helper names OpenRouter, Groq, Qwen and request limits. In plain English: the app asks you to choose an engine you never heard of. Fix: one Auto-pick switch, engines chosen in code (round 4).
5. **P1 · Copy** (Message box capture, "Sending a message during a reply"). Problem: the value "Queue" needs a 3-line helper to make sense. In plain English: the choice only makes sense after you read a paragraph. Fix: options "Send right now" and "Wait until the reply ends", no helper.
6. **P1 · Consistency** (inventory files). Problem: the same value is edited in two places (Groq key, Git fetch interval, status check interval, model for writing text, new-chat folder). In plain English: you change a setting in one tab and it changes in another tab you did not see. Fix: one row per value (README "Tab map").
7. **P2 · Helper text on every row.** Problem: rows like "Show menu bar" repeat the label. Fix: cut helpers the label already says (AGENTS rule 26).
8. **P2 · Jargon.** "prompt cache", "Retro", "turn", "T3 Connect", "EAS". Fix: copy rules in [README.md](./README.md).
9. **P2 · Dead route.** `/settings/scheduled-tasks` redirects to `/automations` but keeps a label and an icon. Fix: delete them from the settings maps.

## Heuristics (Nielsen, 0 to 4)

- Visibility of system status: 3
- Match with the real world: 2 (jargon, engine names)
- User control and freedom: 3 (Restore device defaults, Back to app)
- Consistency and standards: 2 (duplicate rows, uneven group headings)
- Error prevention: 3
- Recognition rather than recall: 2 (24 tabs, unclear groups)
- Flexibility and efficiency: 3 (search with `/`)
- Aesthetic and minimalist design: 1 (row and helper count)
- Help users recover from errors: 3
- Help and documentation: 3

Total 25/40. The pass line is 28.

## Not covered

Empty and error states were not captured per tab. The first-run build has no data on most tabs, so each tab showed its empty state. Phase 2 re-runs this audit on the built layout.
