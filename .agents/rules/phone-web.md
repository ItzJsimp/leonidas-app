# Check the phone web app (every agent, every provider)

Beta users open Leonidas in a phone browser. This is `apps/web` at about 390 px, not the native app in `apps/mobile`. The native app is on hold.

## When a check is needed

| Change                                                                      | Check                                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------- |
| A screen, dialog, menu, composer or chat row that a phone can open          | Yes                                                     |
| A new feature in the desktop app                                            | Yes. Decide how a phone user reaches it.                |
| A feature that uses a hotkey, hover, right click, drag or a desktop window  | Yes. Give the phone a tap path, or say why it has none. |
| A list, setting or choice that a user expects to be the same on both        | Yes. Keep it on the server, not in one browser.         |
| A window title bar, tray, installer, desktop overlay or other Electron part | No                                                      |
| A refactor, type or test change that draws nothing new                      | No                                                      |

## How to check

1. Open the screen at 390 x 844 with the [test-leonidas-app](../skills/test-leonidas-app/SKILL.md) skill.
2. Look for text that is cut off, sideways scroll and controls under the keyboard or the home bar.
3. Use each control by tap. A tap target is 44 px or more.
4. Open the state that replaces the usual layout: a question card, an error, a long list, an empty list.
5. Load the [mobile-native](../skills/mobile-native/SKILL.md) skill for touch, keyboard, scroll and safe area work.
6. Say what needs a real phone. A desktop browser cannot show the iPhone keyboard, microphone prompt or text selection menu.

## Proof

A commit that changes phone UI needs one trailer. `scripts/guard-commit-message.ts` blocks the commit without it.

- `Phone-Web: checked at 390 px, <what you saw>`
- `Phone-Web: not needed, <reason>`

Never write `checked` for a screen you did not open.
