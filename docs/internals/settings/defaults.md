# Default settings

The value each setting ships with, and why. Decided on 2026-12-24. **Changed** marks a new value. **Owner** marks a choice the operator made. The aim is the most capable setup that never spends money, never sends data out, and never loses work without a choice.

## How a new default reaches an existing install

- **Server settings** save only values that differ from the default. A new default applies after the update.
- **App settings** save every value. `updateClientDefaults` in `packages/contracts/src/settings.ts` moves each value that still equals its old default, once per `CLIENT_DEFAULTS_REVISION`. A later choice stays.
- **Cleanup rules** and **Permissions for new chats** do not move. One deletes files and the other lowers a safety limit, so a saved setup stays as it is.

## General

- Notifications: desktop with sound. In-app notices: on. **Existing installs move from Off.** A finished chat is the main thing a user waits for.
- Quiet hours: off (22:00 to 07:00 when turned on). Work hours differ too much to guess.
- Quit key: hold. It stops an accidental quit that ends running agents.
- Time format: the system format.
- Keep this computer awake while agents work: on (**New**, 2026-12-26). A computer that sleeps stops a long run. The screen can still turn off.

## Appearance

- Same side panel width in every chat: on (**New**, 2026-12-26). One resize is enough.
- Color scheme: dark. Chat width: comfortable. Contrast: 100. Glass: 80.
- Fonts: interface 16 px, messages 14 px, code 13 px, terminal 13 px (**Changed** from 12, so the one Monospace font row sets one size).
- Motion: full. **Existing installs move from Reduced.** Always animate: on, but a saved Off stays, because it follows the system reduced-motion setting.

## Chats

- Sending during a reply: send right now. **Existing installs move from Wait.**
- When a chat hits a usage limit: pause until the reset. **Changed, Owner** (was Wait for me). It sends nothing by itself.
- Offer a handoff when a chat is full: on. **Changed, Owner.** At 55 percent context, the app asks to continue in a new chat. It uses no tokens until the user accepts.
- Write a retro before archiving: on. **Changed, Owner.** It runs only for a Claude chat over 200,000 tokens with a warm cache.
- Fallback model: none (**New**, 2026-12-26). The app cannot guess which second plan the user wants to use.
- Reasoning effort: the model's own default. A fixed level is wrong for half of the models.
- Message prediction, Rich text, Shrink when you scroll: on. Prediction uses local history, not a paid model.
- Show tool calls: All (**New**, 2026-12-26). Agent activity already folds the live steps.
- Open chats at my last message: on (**New**, 2026-12-26). The user reads a reply from its start.
- Mark chats as done: after a merge, or after 3 days with no activity.
- Permissions: Auto on a new install.

## AI accounts

- Update AI tools automatically: on (**New**, 2026-12-26). It waits one day after a release and installs only when no agent works.
- Ollama account: on when Ollama has models and the Claude tool is installed. A saved Off stays.

## Agents

- Let agents start helpers: on. Helpers at once: 3. **Changed, Owner** (was 2). Daily spend cap: 5 US dollars for API-key accounts.
- AI browser access: on. Keep website logins: on. **Changed, Owner.** The user signs in to each site, and the AI asks before it buys, posts or sends.
- Open links in: the system browser. Floating preview: on.
- Show my input in recordings: off. A recording can show a typed password.
- Device access: off. It needs a phone, a simulator or a host first.

## Code

- Automatically pull: on. It skips folders with local changes.
- Start from the latest remote branch: on. Branch names: from the task.
- Cleanup: merged copies (**Changed, Owner**), copies with 14 inactive days, browser captures after 14 days, logs after 30 days. A copy with any local file stays, also one that git ignores, such as `.env` or build output (**Changed, Owner**, 2026-12-26). Only `node_modules` does not count. A lost key costs more than disk space.
- Hide whitespace-only changes, Changed files start collapsed, Wrap long lines: on.
- Open panels when the AI changes files: on. **Existing installs move from Off.**
- Remove AI co-author lines: off. Credit is a choice for each team.
- Review guides: off, **Owner**. They use tokens for each pull request.

## Computers, Capture, System

- Network access, Tailscale, remote access and work sharing: off. Each one opens the computer to other devices.
- Screenshots and dictation shortcuts: off until set. They take keys from the whole computer.
- Background activity: balanced. Cache warnings: on.
