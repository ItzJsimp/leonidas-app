# Keyboard audit: apps/web

Date: 2026-12-20. Build: v0.124.318+18, isolated dev server (`scripts/dev-isolated.ps1 -Mode web`), incognito preview tab, 1280x800, demo data.

Method: Tab, Shift+Tab, Enter, Space and Escape only. A `focusin` logger recorded each stop: name, role, focus style and whether focus stayed. A sweep then compared the focused and unfocused styles of every focusable control, with transitions off. A hidden preview tab pauses CSS transitions, so a raw read can report a false "no ring".

Screenshots are in `~/.t3/userdata/browser-artifacts/`. Each row gives the file name.

## Counts by area

| Area                          | Failures | Result                                     |
| ----------------------------- | -------- | ------------------------------------------ |
| Sidebar                       | 1        | Wrong tab order                            |
| New chat                      | 0        | Pass                                       |
| Composer                      | 2        | 1 focus dead end (blocker), 1 focus return |
| Settings                      | 1        | Escape loses focus                         |
| Dialog (command palette)      | 1        | Unlabeled tab stop                         |
| Menu (menu bar, composer "+") | 0        | Pass                                       |
| Model picker popover (extra)  | 1        | Unlabeled control                          |
| **Total**                     | **6**    | 1 blocker, 2 major, 3 minor                |

No screen needed a login. All six areas were reached.

Status: all 6 failures are fixed on branch `task/keyboard-audit`, and each fix was checked in the browser. `VoiceSlot.browser.test.tsx` covers fix 1. For fix 3, only the header path is changed. When a right panel is open, the controls render at the root of `ChatView` and still come before the chat column.

## Failures

### 1. Composer: Dictate button drops focus (blocker)

- **Type:** focus trap (dead end). Tab forward cannot pass the mic button.
- **Proof:** Focus lands on "Dictate a prompt" and goes to `<body>` 10 to 40 ms later (`focusout`, `relatedTarget = null`). The next Tab lands on Dictate again. Send, the context button and the footer are unreachable with Tab forward.
- **Cause:** `VoiceSlot` passes a new callback ref on every render. React calls it again on each composer render, and `slot.append(host)` moves the mic host node, which blurs it. A MutationObserver showed the host removed and added again on each render.
- **Owner:** [apps/web/src/components/voice/VoiceSlot.tsx](../apps/web/src/components/voice/VoiceSlot.tsx) line 19
- **Fix:** Append only when the host is not already there: `if (slot && host.parentElement !== slot) slot.append(host);`
- **Screenshot:** `browser-screenshot-localhost-mxwrjfmo-5567dc8d.png` (after Tab from "+": no focus anywhere)
- **Side note:** The composer re-renders without user input (a constant loop of mutations). Check this with the `performance-gate` skill when you make the fix.

### 2. Settings: Escape drops focus to the page body (major)

- **Type:** Escape closes the dialog, but focus does not go back.
- **Proof:** Open Settings with Enter on the sidebar link, then press Escape. The dialog closes and `document.activeElement` is `<body>`. The next Tab starts again at "Skip to content".
- **Owner:** [apps/web/src/components/AppRouteModal.tsx](../apps/web/src/components/AppRouteModal.tsx) line 65 (`finalFocus={false}`)
- **Fix:** Capture `document.activeElement` when the modal opens and pass it as `finalFocus`. If it is gone, fall back to the composer.
- **Screenshot:** `browser-screenshot-localhost-mxwrj6b0-33071f2e.png`

### 3. Sidebar and header: title bar icons come after the chat list (major)

- **Type:** wrong tab order.
- **Proof:** Forward order: chat list (Today, Main chat, Snooze, Archive chat, Archive 8), then "Chat panes", "Details panel" and "Notifications" (top-right title bar, y=12), then "Hide the chat list" (chat header, top left), then the composer. The user jumps from the bottom of the chat list to the top-right corner and back to the left.
- **Owner:** [apps/web/src/components/ChatView.tsx](../apps/web/src/components/ChatView.tsx) line 10994 (`<PanelLayoutControls>`), with [apps/web/src/components/twoState/ChatPane.tsx](../apps/web/src/components/twoState/ChatPane.tsx) line 104 (`listToggle`)
- **Fix:** Render `PanelLayoutControls` after the chat header toggle in DOM order, so the order is chat list, "Hide the chat list", title bar icons, composer.
- **Screenshot:** `browser-screenshot-localhost-mxwrjvww-c39482b6.png` ("Chat panes" focused)

### 4. Model picker: Escape sends focus to the composer, not the trigger (minor)

- **Type:** focus return (wrong tab order after close).
- **Proof:** Enter on the model button opens the picker. Escape closes it, and focus goes to the "Message" box, not to the model button.
- **Owner:** [apps/web/src/components/chat/ProviderModelPicker.tsx](../apps/web/src/components/chat/ProviderModelPicker.tsx)
- **Fix:** Remove the composer refocus on Escape, or set the popover `finalFocus` to the trigger. Keep the composer refocus only after a model is picked.
- **Screenshot:** `browser-screenshot-localhost-mxwrk0as-572ffb4b.png` (picker open)

### 5. Model picker: search field and popup have no label (minor)

- **Type:** unlabeled control.
- **Proof:** "Search models..." has no `aria-label`, `<label>` or `aria-labelledby`. The placeholder is its only name. The popup (`role="dialog"`) has no accessible name.
- **Owner:** [apps/web/src/components/chat/ModelPickerContent.tsx](../apps/web/src/components/chat/ModelPickerContent.tsx) line 943
- **Fix:** Add `aria-label="Search models"` to the input and `aria-label="Choose a model"` to the popover popup.
- **Screenshot:** `browser-screenshot-localhost-mxwrk0as-572ffb4b.png`

### 6. Command palette: result list is a tab stop with no name (minor)

- **Type:** unlabeled control.
- **Proof:** Tab from the palette search goes to the scrolling results `<div>`. Chrome makes it focusable because it scrolls. It has no role, no tabindex and no name, and arrow keys from the search already move through results.
- **Owner:** [apps/web/src/components/CommandPaletteResults.tsx](../apps/web/src/components/CommandPaletteResults.tsx) line 145
- **Fix:** Add `tabIndex={-1}` to the scroll container so Tab goes from the search straight to the next control.
- **Screenshot:** `browser-screenshot-localhost-mxwrk5ne-be91244d.png`

## Passed checks

- **Focus rings:** All 52 Settings controls and all main-screen controls change style on focus. The composer shows a caret. The search fields show a border. "Resize sidebar" shows its accent line. A first read reported no ring there, but that was a paused transition.
- **Skip link:** "Skip to content" is the first stop, becomes visible on focus, and Enter moves focus to `<main>`.
- **Menus:** File menu (Enter) and composer "+" menu (Space) open with focus on the first item. Escape closes them and returns focus to the trigger.
- **Command palette:** Ctrl+K opens it with focus in search. Tab stays inside (focus guards work). Escape closes it and returns focus.
- **Settings dialog:** Focus starts on the dialog, and Tab order is logical. The current section has `aria-current="page"`.
- **Labels:** No focusable control on the main screen or in Settings has an empty accessible name.

## Notes (not failures)

- Settings puts 24 section buttons before the content. A keyboard user tabs through all of them to reach a setting. A roving tablist (arrow keys between sections, one Tab stop) would cut this to one stop.
- The page has about 40 empty portal `<div>` nodes under `<body>` (`_r_8l_` and on). They may be tooltip portals that never unmount. This is outside the keyboard scope.
- Not tested: Arrow keys inside menus and lists. The task allowed only Tab, Shift+Tab, Enter, Space and Escape.
