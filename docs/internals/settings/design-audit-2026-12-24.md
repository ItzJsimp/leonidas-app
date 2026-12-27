# Design audit: Settings, flat-row restyle

Verdict: PASS (0 P0, 0 P1, 3 P2) · Heuristics 34/40 · Settings (window, sidebar, all tabs) · judged against [DESIGN.md](../../../DESIGN.md)

- **Surface:** Settings dialog over the app. Mode: Operate. Previous audit: [design-audit-2026-12-23.md](./design-audit-2026-12-23.md) (PASS, 32/40).
- **Reference:** three screenshots from the operator: an icon-and-name sidebar, an Appearance page and a Memory page with flat rows.
- **Evidence:** first-run isolated dev build. [Appearance at 1920 px](./evidence/2026-12-24-appearance-1920.png), [Appearance with Advanced on at 1280 px](./evidence/2026-12-24-appearance-advanced-1280.png), [Settings list at 390 px](./evidence/2026-12-24-settings-list-390.png).
- **Measured window:** 1024 x 1152 at 2560 x 1440, 960 x 864 at 1920 x 1080, 960 x 640 at 1280 x 800. At 390 px it fills the screen.
- **Resized later on 2026-12-24** at the operator's request: 72 percent high and 30 percent wider. Now 1331 x 1037 at 2560 x 1440, 1248 x 778 at 1920 x 1080, and 1152 x 576 at 1280 x 800 ([capture](./evidence/2026-12-24-appearance-72x52-1280.png)).
- **Measured sidebar:** text and icon have the same color as the foreground token at rest, in dark and light mode. Hover and the open tab change only the background.

## Findings, fixed

1. **P1 · All tabs.** Row titles used the condensed display font, because a global rule covers every h1 to h3. Settings titles now use the interface font.
2. **P1 · All tabs.** Every group was a filled card with a border, and most selects had a second box in it. Rows are now flat with one hairline, and selects show no box at rest.
3. **P1 · Sidebar.** Names and icons were gray and turned white on hover. They now stay in the foreground color.
4. **P1 · Appearance.** Large mode tiles and font previews filled the first screen. Color scheme is now one row with 3 icons, and the first screen shows 7 settings and the themes.
5. **P1 · Local models.** Tool cards came before the model table. The table is now first, and the tools are rows.
6. **P2 · Computers.** The empty state said "No saved saved computers". It is now a normal row.
7. **P2 · Local models.** A list was inside a paragraph in the Model scores row, which is invalid HTML.
8. **P2 · 390 px.** Select text sat 10 px to the right of its label. Both now start at the same line.
9. **P2 · All tabs.** Many helper lines repeated the label. They are cut or shortened.

## Open, P2

1. **Code tab.** "New separate copies" and "Separate copies" are two sections about one object. Fix: merge them.
2. **AI accounts.** The page title and the first heading have the same text. Fix: remove the heading and move the "Checked" control to the page header.
3. **Agents.** Two helper lines name the file `model-tiers.json`. Fix: show them only when that file exists.

## Heuristics (Nielsen, 0 to 4)

- Visibility of system status: 3
- Match with the real world: 3
- User control and freedom: 3
- Consistency and standards: 4 (one row pattern on all tabs)
- Error prevention: 3
- Recognition rather than recall: 4
- Flexibility and efficiency: 4
- Aesthetic and minimalist design: 4
- Help users recover from errors: 3
- Help and documentation: 3

Total 34/40. The pass line is 28.

## Not covered

The Project tab, the desktop-only rows (updates, quit key, WSL, capture) and connected AI accounts do not show in a first-run web build. They use the same row components.

## Follow-up on 2026-12-26: folds

The sidebar switch is gone. Each section ends with a folded "Advanced settings" part. Checked by eye on Chats and Agents at 1280 px and on Agents at 390 px: no sideways scroll, 44 px fold button, and a link to a folded row opens its fold. Captures: `evidence/2026-12-26-agents-fold-1280.png` and `evidence/2026-12-26-agents-fold-390.png`. A script opened every fold on 10 tabs. No full rubric score was run.
