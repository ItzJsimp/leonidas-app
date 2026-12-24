# 0002: Duties run in the app tray

- **Status:** active
- **Date:** 2026-12-18

Always-on agents run as Duties inside Leonidas, started at login and kept alive from the tray. No separate app or gateway.

## Context

Hermes Desktop was the always-on orchestrator until Jake retired it on 2026-12-08. The main reason was friction: a separate app, a separate gateway and a separate Kanban to keep in sync. Spend also ran away once (OpenRouter, about $15 in 2.5 days), so any always-on worker needs hard brakes.

## Decision

1. An Agent is one definition from the Agents tab. A Duty puts it on duty: the Stage it owns, its autonomy level, its engine and its brakes.
2. A Duty runner in the server wakes on board events plus a slow tick. It makes no model call when no card waits.
3. Parallel runs are capped by the user (default 6, max 8) and slow down on quota, rate limits or CPU.
4. Three brakes combine: a quota reserve line, a daily dollar cap and away hours.
5. A Steward runs free script checks (duplicates, card loops, stuck runs). An agent wakes only for a judgment call.
6. A failed run retries once, then the card goes to Blocked and Needs you, with a toast.
7. When the board needs an AIOS and none exists, Duties show a disabled state with the reason.
8. Closing the last window destroys it but keeps the app and server on while an agent is on duty, paused or not. The tray icon then offers Open and Quit. Users with no agent on duty can turn on "Keep running in the background" (off by default). If no tray icon can be shown, the app quits, so it never runs unseen. (Added 2026-12-24.)

## Considered Options

- **Keep Hermes as a separate app:** the friction that made Jake retire it.
- **Windows service or scheduled task:** runs without the app, but a task registered from a worktree points at a path that can vanish, and it hides the work from the user.
- **Cloud worker:** costs money and leaves the user's machine.

## Consequences

- **Positive:** one app, one board, visible and steerable work.
- **Tradeoffs:** no runs while the PC sleeps or is off. Full finish on code ships public releases without human eyes unless a Reviewer is on duty. Subscription runs compete with the user's own chats; the quota reserve line guards that.
