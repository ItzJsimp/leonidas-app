# October 56-change audit: triage against main

Source: the audit file was removed from the working tree by a1f350eba. Read it from git: `git show 'a1f350eba^:projects/leonidas-code/handoff-docs/leonidas-code-perf-audit-20261012.md'` in the operator AIOS repo.
Checked: 2026-12-20, against apps/ in this repo, perf/journal.md and perf/2026-12-18-chat-speed/report.md.

Limits: checks were grep and ranged reads. Rows marked 'Not checked' need a measurement before work starts. Commit hashes come from git log. Where no hash is named, the commit was not traced.

| Id  | Title                                      | Status        | Evidence                                                                                                                            | Area               |
| --- | ------------------------------------------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| E1  | Defender exclusions                        | still applies | Machine setting. Not visible in the repo. Not checked.                                                                              | fog                |
| E2  | Move repo and store to SSD                 | still applies | Machine setting. The repo is still on D: per AGENTS.md paths. Needs a decision.                                                     | fog                |
| E3  | One pnpm install at a time                 | still applies | No install lock wrapper in scripts/. Start-AgentTask.ps1 only retries git lock errors.                                              | fog                |
| E4  | Cap concurrent agents                      | still applies | No slot queue found in apps/server/src. KeepWarm.ts is a different feature.                                                         | AI turn            |
| E5  | Cap WSL memory                             | still applies | Machine setting (.wslconfig). Not checked.                                                                                          | fog                |
| E6  | Exclude dev folders from Search index      | still applies | Machine setting. Not checked.                                                                                                       | fog                |
| E7  | git gc and maintenance                     | still applies | Machine setting. Not checked on the current repo.                                                                                   | fog                |
| P1  | Pin context7 MCP, no npx                   | done          | The operator AIOS .mcp.json lines 13 to 16 run node on the global install path.                                                     | -                  |
| P2  | Share or lazy-start MCP servers            | still applies | mem0 starts from .mcp.json per session. No shared server found.                                                                     | AI turn            |
| P3  | Time each Claude query open phase          | still applies | No phase timing found in ClaudeAdapterV2. turn_latency telemetry (c1b5c328522) covers the whole turn only.                          | AI turn            |
| P4  | Lazy skill and command loading             | still applies | No lazy skill description loading found in provider code. Not measured.                                                             | AI turn            |
| P5  | Cache Codex skills probe per cwd           | done          | apps/server/src/provider/CodexProvider.ts near line 685 has a per-cwd cache with a TTL. Commit not traced.                          | -                  |
| P6  | Warm provider per active thread            | still applies | orchestration-v2/KeepWarm.ts keeps the cache warm. It does not keep the process open.                                               | AI turn            |
| P7  | Log real turn start failure cause          | still applies | packages/provider-core/src/server/failure.ts line 61 shows curated causes only. No full chain log found.                            | AI turn            |
| P8  | Codex resume after long run                | still applies | No fix or report found. Open investigation.                                                                                         | AI turn            |
| P9  | Start phase label                          | still applies | No start phase text found in web or server. Not checked in the UI.                                                                  | AI turn            |
| P10 | Separate wait time from model t/s          | still applies | turn_latency event exists, but the counter split was not found.                                                                     | AI turn            |
| G1  | Do not wait for previous checkpoint        | still applies | RunFinalizationService.ts line 59 captures the checkpoint inline. EffectWorker.ts line 495 calls it.                                | AI turn            |
| G2  | Lower git concurrency on Windows           | done          | vcs/VcsProcess.ts line 62: default 2 on win32, env T3_VCS_CONCURRENCY. Not adaptive. Commit not traced.                             | -                  |
| G3  | Status-based checkpoint capture            | still applies | vcs/GitVcsDriverCore.ts line 2349 still runs add -A, now limited to listed paths. 4f918b2ba6e sped up index scanning only.          | AI turn            |
| G4  | Cheaper checkpoint fsync                   | done          | 55ba1baa559 batch fsync on Windows and macOS. core.fsync=objects,reference stays (GitVcsDriver.ts line 836).                        | -                  |
| G5  | fsmonitor and untracked cache              | still applies | vcs/GitVcsDriver.ts lines 429 and 431 still set both to false.                                                                      | AI turn            |
| G6  | Prune old refs/t3 checkpoint refs          | still applies | No prune or retention code for refs/t3 found in checkpointing/.                                                                     | fog                |
| G7  | Single-flight status refresh               | still applies | VcsStatusBroadcaster.ts line 197 has failure backoff only. No single-flight or slow-result backoff found.                           | fog                |
| G8  | Batch PR lookups                           | done          | ThreadPullRequestService.ts line 73 caches identity 15 min. GitManager.ts line 198 backs off failed lookups. Batching not verified. | -                  |
| G9  | Backoff and circuit breaker on git timeout | still applies | No jitter or circuit breaker in vcs/. 30 s timeout still in VcsProcess.ts line 58.                                                  | fog                |
| G10 | Prune stale worktrees                      | still applies | automations/repoHealth.ts exists. Not checked that it prunes. No poll stop for archived ones found.                                 | fog                |
| S1  | Prune orchestration_events                 | still applies | Table still used by ProjectionStore.ts and LegacyV1ThreadImporter.ts. No prune job found.                                           | fog                |
| S2  | Spill large tool output                    | still applies | No truncation or blob spill in orchestration-v2/ProjectionStore.ts.                                                                 | fog                |
| S3  | Paginate thread open                       | still applies | ws.ts line 985 caps resume replay events only. No last-N item load found.                                                           | UI and memory      |
| S4  | Batch event writes                         | still applies | Not checked. No batching change in the log.                                                                                         | fog                |
| S5  | SQLite pragma tuning                       | obsolete      | The audit said tune only after a benchmark. No benchmark exists. No change needed.                                                  | -                  |
| S6  | Sample noisy trace spans                   | still applies | PortScanner.ts line 1053 still traces registerTerminalProcesses per call.                                                           | fog                |
| S7  | Adaptive terminal polling                  | still applies | terminal/Manager.ts line 101: 5 s on Windows. Line 663 backs off on failure only.                                                   | fog                |
| S8  | Event-driven settlement sweep              | still applies | ThreadSettlementService.ts still sweeps every minute (comment near line 392).                                                       | fog                |
| S9  | Async fs in server                         | still applies | 277 sync fs calls in 65 non-test files under apps/server/src.                                                                       | fog                |
| S10 | Effect.forEach concurrency                 | still applies | 252 forEach calls in apps/server/src. About 7 mention concurrency.                                                                  | fog                |
| S11 | Incremental usage and rates cache          | still applies | usage/usageScanCache.ts is still a JSON cache.                                                                                      | fog                |
| S12 | Task board poll every 10 s                 | done          | 97761d7 and 005b320f3cf read only the chat's own card. useLinkedTask.ts uses useVisibleInterval.                                    | -                  |
| S13 | Lower log and browser retention            | still applies | preview/ServerBrowser.ts has no size cap found. Log defaults not checked.                                                           | fog                |
| W1  | Split giant web files                      | still applies | ChatView.tsx 11,988 lines, ChatComposer.tsx 6,924, Sidebar.tsx 4,223. MessagesTimeline.tsx fell to 1,868.                           | UI and memory      |
| W2  | Remove LegacySidebar                       | done          | apps/web/src/components/LegacySidebar.tsx no longer exists.                                                                         | -                  |
| W3  | Prompt prediction focus refresh            | still applies | Not changed in the log. usePromptPrediction.ts not checked line by line.                                                            | UI and memory      |
| W4  | Permission poll 1.5 s                      | done          | permissions/usePermissionStatus.ts line 48 uses useVisibleInterval. Stop-on-pass not checked.                                       | -                  |
| W5  | lucide-react barrel imports                | still applies | 474 root imports now (was 254). eda61837b46 isolated a lazy icon set.                                                               | startup and bundle |
| W6  | Large chunks load on demand                | done          | perf/journal.md 2026-10-15: heic-to is a dynamic import. 347b412a6d2 and 57973f11c22 cut startup code.                              | -                  |
| W7  | content-visibility on timeline rows        | still applies | Used only in pullRequest/ rows. Not in the chat timeline.                                                                           | UI and memory      |
| W8  | Debounce draft storage                     | still applies | 139 localStorage call sites. No debounce found in composerDraftStore.ts.                                                            | UI and memory      |
| W9  | Batch DOM reads and writes                 | still applies | 124 requestAnimationFrame and 266 layout reads. 54af92a4c92 fixed the timeline scroll handler only.                                 | UI and memory      |
| W10 | No extra memo with React Compiler          | obsolete      | Guidance only. No code change to make.                                                                                              | -                  |
| M1  | Mobile list and work log checklist         | still applies | Not checked. No mobile perf commit found.                                                                                           | fog                |
| M2  | shiki dynamic imports on mobile            | still applies | 63 dynamic import sites in apps/mobile shikiReviewHighlighter.ts.                                                                   | startup and bundle |
| D1  | Renderer heap retainers audit              | still applies | No heap leak report in perf/. 2026-11-05-regression is a chat speed A/B.                                                            | UI and memory      |
| D2  | Background throttle and GPU of 2nd window  | still applies | Not checked. No fix found.                                                                                                          | UI and memory      |
| X1  | Startup storage probe                      | still applies | No probe code found in server or web.                                                                                               | fog                |
| X2  | 10-agent soak harness                      | still applies | perf-bench.mjs and server-bench.mjs exist. No multi-agent soak with budgets.                                                        | AI turn            |

## Counts

By status:

- done: 9
- still applies: 45
- obsolete: 2

By area (still applies only):

- UI and memory: 8
- startup and bundle: 2
- AI turn: 13
- fog: 22
