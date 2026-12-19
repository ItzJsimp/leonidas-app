# Release Pipeline, Auto-Healing CI, and Local Hot-Apply Master Plan

- **Decision record:** [ADR-0001](../adr/0001-decoupled-release-and-staged-hot-apply.md)
- **Domain glossary:** [CONTEXT.md](../../CONTEXT.md#release--delivery)
- **Parent task card:** `task-overhaul-release-pipeline-and-local-update-workflow`
- **Date:** 2026-12-17
- **Status:** Approved architecture - tracked across 5 implementation phases

| Phase | Priority | Task Card                                                | Focus                                                                                                                  |
| ----- | -------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1     | Critical | `task-decouple-macos-release-builds-and-fix-ci`          | Standalone `mac-release.yml`, fix failing `main` `CI`, tighten `Test-DevTip.ps1`                                       |
| 2     | High     | `task-add-quiet-window-release-batching-and-soak-shield` | 2h 24/7 quiet-window batching, `Urgent release`, `Pause batch`, `Dogfood soak shield`                                  |
| 3     | High     | `task-build-local-ci-healer-with-self-compiling-guards`  | Local CI watcher, `Failure ledger`, culprit bisect + off-main revert, self-compiling `Immune guard` (60d TTL)          |
| 4     | High     | `task-ship-staged-local-hot-apply-and-flight-deck`       | Staged `Local hot-apply`, `Local unpack`, `Release Flight Deck`, `leo_release_control` MCP, retire legacy live scripts |
| 5     | Medium   | `task-ship-signed-cross-platform-js-delta-releases`      | ~4 MB signed JS `Delta bundle` built on `ubuntu-latest` (~60s) for Windows and macOS                                   |

## Architecture Overview

```mermaid
flowchart LR
  A[Agent Branch] --> B[Invoke-MergeQueue.ps1]
  B --> C[origin/main Landing]
  C --> D[Local Staged Builder + Smoke]
  D --> E[Installed App: Local Hot-Apply]
  E -->|Crash/Rollback| H[Local CI Auto-Healer]
  E -->|Clean Soak Receipt| F[2h Quiet-Window Batcher]
  C --> G[GitHub CI]
  G -->|Code Regression| H
  H -->|3-try Fix + Immune Guard + Ledger| B
  H -->|Bisect & Off-Main Revert| C
  F -->|Green CI + Clean Soak + Not Paused| I[Release Cut]
  U[Urgent Release / Flight Deck / MCP] --> I
  I -->|JS-only: ~90%| J[Signed ~4 MB Delta Bundle on Linux ~60s]
  I -->|Native/Electron/Rust| K[team-release.yml Windows]
  K -->|On Publish| L[mac-release.yml Standalone + Quiet Retry]
```

## Five Frontier Additions Folded In

1. **Signed Cross-Platform JS Delta Releases (Phase 5):** Reuse Phase 4's staged `web + server` slot + automatic `server.asar` rollback publicly. Build a ~4 MB signed delta bundle on `ubuntu-latest` in ~60 s for both Windows and macOS when `apps/desktop`, Electron, Rust, and native deps are unchanged. Full native installers run only on native changes.
2. **Dogfood Soak Shield (Phase 2):** Installed app emits a local soak receipt from existing runtime signals (`RendererMemoryWatchdog.ts`, `trace-latency-report.ts`, uncaught error/rollback counters). Quiet-window batches require a clean soak receipt; any local crash or rollback auto-pauses the batch and hands the exact stack trace + commit SHA straight to the healer.
3. **Self-Compiling Immune Guards with 60-Day TTL (Phase 3):** Every `Code regression` fix compiles its failure signature into a deterministic zero-token guard in `scripts/agent-guard.mjs` or `scripts/Test-DevTip.ps1`. Unused guards auto-prune after 60 days (`triggered_count`, `created_at`) to prevent gate bloat.
4. **Commit-Blame Culprit Bisect + Off-Main Revert-to-Green (Phase 3):** Because `Invoke-MergeQueue.ps1` lands one branch per commit, the healer maps failing tests to the exact suspect commit in `last_green..failing`. If a fast fix fails, it reverts `main` to green and routes the failure trace back to the task branch.
5. **Dev Release Flight Deck + `leo_release_control` MCP Tool (Phase 4):** A dev-only status pill in the app chrome (hidden for normal users) displays the active runtime slot (`packaged` vs `staged @ <sha>`), 1-click instant rollback, pending batch commits + countdown, **Pause Batch**, and **Ship Now (Urgent)**. One MCP tool (`leo_release_control`) exposes batch status, pause, and urgent overrides to agents.

---

## Phased Implementation Roadmap

### Phase 1: Decouple macOS Releases and Turn `main` CI Green

**Goal:** Immediately stop Mac runner-outage failure emails and restore green `ci.yml` on `main`.

- Move `mac` (`macOS arm64 app`) and `mac-attach` (`Attach Mac files`) out of `.github/workflows/team-release.yml` into standalone `.github/workflows/mac-release.yml` triggered on `release: [published]` plus `workflow_dispatch` and quiet retry.
- Update `.github/workflows/retry-mac-release.yml` (or fold into `mac-release.yml`) so hosted runner acquisition timeouts never fail `Team release` or repeat failure emails.
- Diagnose and fix every currently failing `ci.yml` job on `origin/main`:
  - `Lint` -> `vp run knip:check`
  - `Test` -> `apps/mobile/src/dependency-graph.test.ts` (7 forbidden `state -> features` edges)
  - `Test Web` -> `apps/web/src/components/files/projectFilesQueryState.test.tsx`
  - `Test Server` shards 1, 2, 4
- Add missing parity checks (such as `knip:check` on changed packages) to `scripts/Test-DevTip.ps1` so broken CI cannot re-enter through `Invoke-MergeQueue.ps1`.

### Phase 2: 2h Quiet-Window Auto-Batching + Dogfood Soak Shield + Urgent/Pause Controls

**Goal:** Replace per-push release churn with clean, verified batches plus instant urgent override.

- Change `.github/workflows/team-release.yml` from automatic `push: branches: [main]` to `workflow_dispatch` + scheduled batch trigger (or quiet-window controller).
- Implement the 2h 24/7 quiet-window batch controller: cuts a release when (a) unreleased non-doc commits exist on `main`, (b) `main` has been quiet for 2 hours, (c) `CI` is green on tip, (d) no healer run is active, (e) `Pause batch` is off, and (f) the local **Dogfood soak shield** receipt is clean (zero uncaught crashes, zero local rollbacks, zero >2x p95 latency regressions).
- Implement `Urgent release` override: commit trailer `Release-Urgent: <reason>` in `Invoke-MergeQueue.ps1` or explicit CLI/dispatch bypasses the quiet window immediately.
- Wire local crash/rollback telemetry hooks (`RendererMemoryWatchdog.ts`, `trace-latency-report.ts`, backend crash counter) to emit the soak receipt and auto-pause the batch on failure.

### Phase 3: Local CI Auto-Healer, Culprit Bisect, Self-Compiling Immune Guards & Failure Ledger

**Goal:** Zero-touch, permanent remediation of CI and release failures with hard safety bounds.

- Build a zero-cost local watcher (Windows Scheduled Task modeled on `scripts/Invoke-FeedbackTriage.ps1`) polling `CI`, `Team release`, and `mac-release` via `gh` (requires fresh `gh auth login`).
- Classify failures strictly:
  - **Runner outage** (hosted runner acquisition timeout, auth/secret failure, GitHub 5xx): log once, send desktop toast, zero code-fix retries.
  - **Code regression** (tests, types, lint, knip, smoke, build): spawn bounded headless agent in a detached worktree (max 3 tries per failure class).
- **Culprit bisect & off-main bounce:** Map failing test/file paths against `last_green..failing` commits. If a quick fix does not pass in the first pass, revert `main` to green and attach the trace to the originating branch/card.
- **Failure ledger + self-compiling immune guards:** Persist every failure class, root cause, and guard ID in a structured ledger (`docs/operations/failure-ledger.json` or repo-tracked ledger). Every code fix must compile a deterministic preventative check into `scripts/agent-guard.mjs` or `scripts/Test-DevTip.ps1` with `created_at` + `triggered_count` metadata and automatic 60-day unused TTL pruning.

### Phase 4: Staged Local Hot-Apply, Local Unpack, Dev Flight Deck & Legacy Cleanup

**Goal:** Apply verified local web + server updates to the installed app in seconds with zero brick risk, and unify the developer flow.

- Add a staged runtime slot (`<stateDir>/local-runtime/current/`) in `apps/desktop/src/app/DesktopEnvironment.ts` and `DesktopBackendManager.ts` alongside packaged `resources/server.asar`.
- Build a fast post-land stager triggered after `Invoke-MergeQueue.ps1` (or manually): compiles `apps/web` + `apps/server`, runs `scripts/check-web-boot.mjs` + `scripts/smoke.mjs` against staging, and atomically flips `current`.
- **Smart apply UX:** Web UI reloads automatically (~1–5 s); server swaps automatically when no agent turns are active (using `RestartContinuation` + SQLite safety), or shows a one-click **Apply Local Update** banner while chats run.
- **Automatic rollback:** If staged backend boot/readiness fails or crashes within startup grace, `DesktopBackendManager` automatically falls back to `resources/server.asar`, marks the slot unhealthy, and writes a soak failure event.
- **Local unpack:** When a landing touches `apps/desktop` or Rust crates (`services/scribe-engine`, `native/resource-monitor`), run a local unpacked build (~90 s) and prompt for one-click relaunch.
- **Dev Release Flight Deck + `leo_release_control` MCP tool:** Add a dev-only status pill (shown only when local hot-apply is enabled; invisible to normal users) with active slot, 1-click rollback, pending batch commits + countdown, **Pause Batch**, and **Ship Now**. Expose read/pause/urgent controls via `leo_release_control`.
- **Cleanup:** Retire `Start-LeonidasLive.ps1`, `Update-DevBranch.ps1`, `Sync-DevLive.ps1`, and `Run-LeonidasDevServer.ps1`. Keep isolated `Start-LeonidasDev.ps1` solely for `test-leonidas-app` browser tests. Prune stale `C:/lcw` worktrees and update `AGENTS.md`.

### Phase 5: Signed Cross-Platform JS Delta Releases (~60s on Linux)

**Goal:** Deliver ~90% of public releases to Windows and macOS users in ~60 seconds as ~4 MB signed delta bundles.

- Detect native vs. JS-only diff since the last full native installer (`apps/desktop/**`, Electron version, `services/scribe-engine/**`, `native/**`, native node modules).
- For JS-only release cuts, build a single signed `leonidas-bundle-<version>.tar.gz` + detached signature + `bundle-latest.json` on `ubuntu-latest` (~60 s) and publish to GitHub Releases.
- Extend `DesktopUpdates.ts` + Phase 4's staged slot loader to verify signature + SHA-512 digest, unpack into the staged slot, swap with `RestartContinuation`, and auto-rollback to packaged `resources/server.asar` on any startup failure.
- Verify macOS Gatekeeper / code-signing integrity rules (confirming external user-data bundle loading never invalidates the `.app` bundle seal) and Windows Defender / SmartScreen behavior before enabling publicly.

## New-User Invariants

- Zero AIOS or developer files required: normal users never see the Dev Flight Deck, local hot-apply slots, or healer tooling.
- Fallback safety: packaged `resources/server.asar` always remains intact and bootable as the ultimate rollback target.
- No personal data or machine-specific paths committed into this repository.

## Phase 5 status

Slice 1 is built: `packages/shared/src/deltaBundle.ts` (sign, verify, classify), `scripts/build-delta-bundle.ts` and the manual `delta-bundle.yml` workflow. Not built yet:

- The app does not download, verify or apply a bundle. The slot loader still requires the slot `appVersion` to equal the installed version, so it must compare the bundle's `nativeBase` instead.
- The workflow is not wired into `team-release.yml`, and the full Windows installer still builds for every release.
- Gatekeeper and SmartScreen checks have not run. The staged slot stays Windows-only until they do.

Signing key: Ed25519. The private half is the `DELTA_SIGNING_KEY` repo secret and exists nowhere else. To rotate, generate a new pair, set the secret and replace this public key in the app.

```
-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAFNr7m2enOjVwU1dEkJ/wB4Rt3FG1RKTLzPFN2UaXFyc=
-----END PUBLIC KEY-----
```
