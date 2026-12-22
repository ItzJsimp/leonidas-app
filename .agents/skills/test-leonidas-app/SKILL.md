---
name: test-leonidas-app
description: Test Leonidas's web and desktop UI through its built-in Browser panel against isolated development state. Use for browser verification, browser pairing recovery, and test fixtures. Use test-t3-mobile for native mobile verification.
category: code
scope: structural
license: MIT
metadata:
  job: build
---

# Test Leonidas web and desktop

Use Leonidas's built-in Browser panel for verification. If its tools are absent or
the panel reports unavailable, explain the blocker and stop verification.
Do not install or switch to another automation system. For native mobile
testing, use [test-t3-mobile](../test-t3-mobile/SKILL.md).

## Start the app

Reuse this task's healthy dev server. Otherwise run `vp run dev` from the
repository root and retain its terminal session. Use the worktree's ignored
`.t3` state and read the actual ports and pairing URL from the dev-runner output.
Never run against `~/.t3/userdata` or set `VITE_HTTP_URL` or `VITE_WS_URL`.

Test with meaningful project and thread data. Read
[references/sqlite-fixtures.md](references/sqlite-fixtures.md) only when
inspecting or seeding SQLite. Stop the test server before direct fixture writes.

## First-run walks

To test what a new user sees, start with
`pwsh -NoProfile -File scripts/dev-isolated.ps1 -Mode web -FirstRun`. It hides
the parent AIOS and this computer's AI sign-ins. Open the pairing URL with
`preview_open` and `profileId: "incognito"`, because the default profile keeps
old settings for the same origin.

## Free-AI features

A dev server has no local model and no free key. To test Help answers, Auto-pick
or Word help, run `node scripts/dev-fake-llm.mjs [rules.json]` in the background.
It serves fixed answers on the local-model port and counts calls at `/calls`.
Its header lists the rules format.

## Use the Browser panel

If the page returns status 431 (header too large), the default profile holds too many
`localhost` cookies. Open the pairing URL with `profileId: "incognito"`.

Call `preview_status`, then `preview_open` if the Browser panel is
closed. Navigate to the complete startup pairing URL once with
`preview_navigate`, then use `preview_snapshot` and Leonidas's interaction tools.
If the token was consumed or expired, run `node apps/server/src/bin.ts pair`
for a fresh one. Keep using the same tab.

## Server-down states

To test what a page shows when the server stops, stop only the API server. Keep Vite running.

1. Load the app while the server runs. A reload while it is down shows the root "Still connecting" screen, not the page.
2. Stop the process that listens on the server port (`node src/bin.ts`). Its `node --watch` parent stays alive.
3. Open each page with in-app navigation: click a link, or `history.pushState` then a `popstate` event in `preview_evaluate`.
4. Restart the server: change the modified time of `apps/server/package.json`. `node --watch` starts it again in about 5 s.

`preview_evaluate` stops at 15 s. Check one page for each call.

## Verify and retain

Exercise the affected flow and capture the state that proves it works. Keep
the server, state, and panel available while the user inspects or iterates.
An assistant turn ending is not teardown. Stop only processes you started,
using retained terminal sessions or captured PIDs.

When sharing is requested, start with `vp run dev --share` and give the user
a fresh complete pairing URL that you have not consumed. Keep other credentials
out of screenshots, commits, and replies.
