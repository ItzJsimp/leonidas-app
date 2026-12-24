# Design audit: Settings, 12-tab layout

Verdict: PASS (0 P0, 0 P1, 3 P2) · Heuristics 32/40 · Settings (all tabs, shell) · judged against [DESIGN.md](../../../DESIGN.md)

- **Surface:** Settings dialog over the app. Mode: Operate. The earlier audit of the old layout: [design-audit-2026-12-21.md](./design-audit-2026-12-21.md) (FAIL, 6 P1, 25/40).
- **Evidence:** first-run isolated dev build, 2026-12-23. [Chats at 1280 px](./evidence/2026-12-23-chats-1280.png), [Agents with Advanced on at 1024 px](./evidence/2026-12-23-agents-advanced-1024.png), [Settings list at 390 px](./evidence/2026-12-23-settings-list-390.png).
- **Measured:** 11 tabs on a new install (12 with a project), down from 21. All tabs fit at 1280 x 800 without a scroll. The phone list of tabs fits one screen, down from 1.6. No tab scrolls sideways at 390 px with Advanced on.

## Findings from this pass, fixed

1. **P1 · Agents, 390 px.** The Helper model preferences pickers went 10 px past the screen edge. The pickers now shrink.
2. **P1 · Chats, 390 px.** The Snooze options row went 55 px past the screen edge. The row now wraps. This defect is older than the redesign.
3. **P1 · AI accounts.** The hidden "Advanced" fold held the OpenRouter key and the Antigravity sign-in. A fold with sign-in fields now always shows and is named "Account settings".
4. **P2 · Headings.** "Browser" showed twice and "Writing text" showed on two tabs. Each heading is now used once.

## Open, P2

1. **Helper text.** Many rows keep a helper that repeats the label, for example "Cache warnings". Fix: cut them with the Phase 3 copy pass.
2. **Code tab.** "New separate copies" and "Separate copies" are two sections about one object. Fix: merge them.
3. **Default model.** The empty value reads "No providers available". The rest of the app says "AI accounts". Fix: rename it.

## Heuristics (Nielsen, 0 to 4)

- Visibility of system status: 3
- Match with the real world: 3
- User control and freedom: 3
- Consistency and standards: 3
- Error prevention: 3
- Recognition rather than recall: 4 (11 tabs, 4 named groups)
- Flexibility and efficiency: 4 (search opens hidden rows)
- Aesthetic and minimalist design: 3
- Help users recover from errors: 3
- Help and documentation: 3

Total 32/40. The pass line is 28.

## Not covered

The Project tab, the desktop-only rows (updates, quit key, WSL, capture) and connected AI accounts do not show in a first-run web build. Unit and browser tests cover their placement, not their look.
