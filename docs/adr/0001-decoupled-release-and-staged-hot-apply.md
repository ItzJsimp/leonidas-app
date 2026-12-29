# 0001: Decoupled Quiet-Window Releases, Self-Healing CI, and Staged Hot-Apply

- **Status:** active
- **Date:** 2026-12-17

We decouple `main` landings from public release cuts, move macOS builds out of `team-release.yml`, run a local self-healing CI watcher with self-compiling preventative guards, and add a verified staged `web + server` runtime slot to `apps/desktop` that powers both instant local hot-apply and future ~60-second signed cross-platform JS delta releases.

## Amendment 2026-12-25: approve first, land later

The first version built only `main`, refused every build when one desktop file changed, and showed only a commit id. This replaces points 1 and 4 where they differ.

- **Source:** a local build is `main` plus each change the owner approved in a chat. A change lands 2 hours after approval, when its checks pass. A failed landing keeps the change in the app and returns it to its chat. We accept that the owner's app can run code that has not passed the merge checks. The smoke test and the rollback stay.
- **Apply:** interface changes reload at once. An approved server change restarts the app after running agents wait at a safe point, inside a tool call, so their turns stay open and `RestartContinuation` resumes them. After 5 minutes the owner decides. Other server changes wait for an idle moment.
- **Desktop shell:** a change there builds a whole app into `local-runtime/apps/<sha>` and starts it from there. That path is a link to one of a few reused folders, because Windows Firewall asks once for each program path. The installed app is never overwritten, and it takes over again when a local app does not finish its start.
- **Team releases:** two a day, in the hour after 8 AM and 8 PM Arizona time, from the newest commit that passed CI. This replaces the 2-hour quiet window. `Release-Urgent` and Pause stay.

We rejected landing first with a faster build, because the merge checks would still come before every test in the app. We rejected ending an agent's turn at the pause, because a parent agent would read that as a finished helper.

## Amendment 2026-12-26: one release a day, and nothing approved gets lost

This replaces the "Team releases" point above.

- **Release:** one a day at 8 AM Pacific time, so users get one update. GitHub ran the 20 minute schedule only every few hours and often missed the hour. The owner's computer now also asks at 8:00, 8:20 and 8:40 AM. A run later that day still releases.
- **Early release:** agents run the process, but an early release needs a `Release-Urgent` commit that passed CI. Between December 21 and 26, 10 of 15 completed releases were started by hand. The owner's Ship now button in Settings has no such check.
- **Landing:** on December 26 the merge queue deleted a landed worktree for 5 hours at low disk priority, and every approved change waited behind it. Changes that waited over 60 minutes were marked "not landed" and never tried again. The delete now runs in its own process, and a wait is retried. Only a conflict or a failed check returns to its chat.

## Context

Every push to `main` previously started a full Windows and macOS release build. Bursts of agent landings queued 20 runs in 20 hours, cancelled in-flight builds, and failed 14 of 20 runs because GitHub hosted `macos-latest` arm64 runners timed out after 15 minutes without acquiring a host. Meanwhile, `ci.yml` drifted red (`knip:check`, mobile dependency graph, web and server tests) because the local landing gate (`scripts/Test-DevTip.ps1`) skipped those checks. Finally, testing a server change locally required either a separate dev profile or a full GitHub release cycle, even though `apps/server` already supported UI hot-reload (`LEONIDAS_WEB_DIST`) and safe restart continuation.

## Decision

1. **Landing vs. release cut:** Merging a verified branch onto `main` never auto-publishes an installer. A 2-hour quiet-window batcher cuts a public release 24/7 once `main` has unreleased commits, `CI` is green, no healer run is active, `Pause batch` is off, and the local dogfood soak shield reports zero crashes, rollbacks, or latency regressions. Both operators (in-app Flight Deck / CLI) and agents (`Release-Urgent` trailer or `leo_release_control` MCP tool) can cut an `Urgent release` immediately.
2. **Decoupled macOS workflow:** `macOS arm64 app` and `Attach Mac files` move from `team-release.yml` into a standalone `mac-release.yml` triggered after Windows publishes, with quiet scheduled retries. Windows releases stay green and stop emitting Mac runner-outage failure emails.
3. **Local CI auto-healer with self-compiling immune guards:** A zero-cost local watcher classifies failures into `Code regression` vs. `Runner outage`. Runner outages escalate immediately without code retries. Code regressions get up to 3 bounded fix attempts with commit-blame culprit attribution (and off-main revert-to-green if a fast fix fails). Every code fix must log to the `Failure ledger` and compile a deterministic preventative check into `scripts/agent-guard.mjs` or `scripts/Test-DevTip.ps1` with a 60-day unused TTL so checks stay fast.
4. **Staged local hot-apply and local unpack:** `apps/desktop` gains a verified staged `web + server` slot beside `resources/server.asar`. After landing, a local builder compiles and smoke-tests (`check-web-boot.mjs`, `smoke.mjs`) the staged slot, auto-reloads UI, swaps the server automatically when no agent turns are active (or shows a one-click banner when busy), and automatically rolls back to `resources/server.asar` if boot or readiness fails. Electron main or Rust changes trigger a local unpacked build (~90 s) and one-click relaunch. Legacy live scripts (`Start-LeonidasLive.ps1` and the `dev-live` sync stack) retire; isolated `Leonidas (Dev)` stays only for browser tests.
5. **Cross-platform signed JS delta releases:** Once the staged slot proves stable locally, releases that change only `apps/web` and `apps/server` (~90% of releases) publish a ~4 MB signed delta bundle built on `ubuntu-latest` in ~60 s for both Windows and macOS, bypassing macOS runner queues and Windows SmartScreen. Full native installers build only when `apps/desktop`, Electron, Rust (`scribe-engine` / `resource-monitor`), or native dependencies change.

## Considered Options

- **Keep per-push releases with separate Mac:** Still spams users with rapid installers and wastes CI minutes during bursts.
- **Official `nightly` prerelease channel instead of local hot-apply:** Reuses existing `DesktopUpdates.ts` channel support, but still imposes a 10–15 minute GitHub round-trip for every local iteration.
- **GitHub Actions CI healer instead of local watcher:** Runs while the local workstation is off, but cannot directly update local landing gates or avoid hosted-runner overhead.
- **UI-only `LEONIDAS_WEB_DIST` reload:** Avoids backend swap complexity, but leaves server changes stuck behind full installers and blocks the delta-bundle path.

## Consequences

- **Positive:** Immediate end to Mac queue failure emails; sub-minute local iteration on web and server with zero-risk `server.asar` fallback; permanent elimination of recurring CI failure classes; ~30x smaller public JS updates (~4 MB vs. ~150 MB) and ~60 s cross-platform release cuts once Phase 5 ships.
- **Tradeoffs:** 24/7 quiet-window batching can publish overnight unless `Pause batch` is on. Local hot-apply tests on the primary workstation only; other devices receive batched `latest` releases. The local healer pauses while the workstation is off and catches up on wake.
- **Security constraint:** Public delta bundles in Phase 5 require detached cryptographic signature verification and macOS Gatekeeper / notarization verification before rollout, and must never bypass integrity checks on `server.asar` fallback.
