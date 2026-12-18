# Keep the Doop canvas current (every agent, every provider)

The Doop canvas "Leonidas app" (`B6wLKwpAtC`) is the design record. It must match the shipped screens. The full steps are in the `doop` skill (operator AIOS) and its Leonidas facts file.

## When an update is needed

| Change                                                    | Update the canvas                           |
| --------------------------------------------------------- | ------------------------------------------- |
| A screen, dialog, menu, row or composer part looks new    | Yes. Replace the pick frame with the build. |
| A reusable piece appears in a second place                | Yes. Make it a component with a code path.  |
| A refactor, type or test change that draws nothing new    | No                                          |
| A desktop-only part (title bar, tray, installer, overlay) | No                                          |

## How

1. Find the surface page and its pick frame (`get_canvas`, `view: "pages"`). Run `list_components` before you write markup.
2. Update the pick frame once with the built screen. Name layers `<Role> · <label>`. Do not touch an approved frame.
3. Move rejected options to `Archive`. Never delete a frame.
4. Run `python -I scripts/audit_canvas.py B6wLKwpAtC --layers` from the doop skill. Fix each violation.

## Proof

A commit that changes UI files in `apps/web/src` needs one trailer. `scripts/guard-commit-message.ts` blocks the commit without it. A nightly audit also files a task card when the canvas drifts.

- `Doop: updated <frame id>, <what changed>`
- `Doop: not needed, <reason>`

Never write `updated` for a frame you did not change.
