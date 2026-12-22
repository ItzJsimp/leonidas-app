# AI turn latency and cost breakdown (2026-12-20)

Card: task-research-ai-turn-latency-and-cost-breakdown. No product code changed. Numbers and code paths only.

## Method and data window

- **Turn data:** `~/.t3/userdata/statev2.sqlite`, opened read-only (`mode=ro`, `query_only`). The file is 10 GB, so no `VACUUM INTO` copy was made. The live file was not written.
- **Window:** runs from 2026-10-10 to 2026-12-20 (8756 runs, 8721 provider turns). Turns: Claude 7432, Codex 780, Antigravity 509.
- **Trace data:** `node scripts/trace-latency-report.ts --top 400`. It read 11 server trace files, 285 minutes, 232848 spans. Window is the last 4.75 hours only.
- **Stage definitions (from the database):**
  - Send to turn start = run `requested_at` to provider turn `started_at`. Includes queue wait, session start and MCP init on a cold session.
  - First token = turn `started_at` to the first `assistant_message` or `reasoning` item `startedAt`. Same rule as `measureTurnTiming` in `apps/web/src/components/chat/AgentVelocityMeter.logic.ts`.
  - Last token = turn `completed_at`. Only turns in status completed, failed or interrupted.
- **Tokens:** `turnTokenUsage` in the provider turn payload. It sums all model calls in one turn, so one turn counts the same cached prefix many times.
- **Injected tokens:** 4 characters per token. No tokenizer was installed.
- **turn_latency event:** built in `apps/web/src/components/usageAnalytics/useTurnLatencyTelemetry.ts` and sent by `sendUsageEvent`. It is not stored locally, so the database was used instead.
- **leo_perf_turn_report:** loaded, but it reads one thread and not the whole fleet. Not used.

## Latency table (all times in seconds)

Claude and Codex, from the database. Claude includes all Claude accounts.

| Stage                     | Provider | n    | p50  | p95  | p99  |
| ------------------------- | -------- | ---- | ---- | ---- | ---- |
| Send to turn start        | Claude   | 7432 | 0.36 | 33.0 | 367  |
| Send to turn start        | Codex    | 634  | 1.06 | 70.0 | 245  |
| Turn start to first token | Claude   | 7207 | 4.2  | 42.4 | 99.5 |
| Turn start to first token | Codex    | 747  | 4.9  | 26.1 | 79.1 |
| Turn start to last token  | Claude   | 7286 | 97   | 2092 | 6137 |
| Turn start to last token  | Codex    | 771  | 95   | 1595 | 3374 |

Long tails are mostly agent runs with many tool calls and approval waits. They are not Leonidas overhead.

Cold-session stages, from server traces. Claude only, last 4.75 hours.

| Span                                                        | n   | p50  | p95   | p99   |
| ----------------------------------------------------------- | --- | ---- | ----- | ----- |
| `ClaudeAgentSdkQueryRunner.open.spawn` (to provider spawn)  | 18  | 0.09 | 0.17  | 0.17  |
| `ClaudeAgentSdkQueryRunner.open.mcpInit` (to session ready) | 18  | 22.0 | 71.0  | 71.0  |
| `ClaudeAdapterV2.startTurn`                                 | 45  | 18.9 | 63.0  | 74.7  |
| `RunExecutionService.startRootRun`                          | 45  | 5.9  | 145.7 | 150.0 |
| `ProviderTurnStartService.start`                            | 45  | 6.1  | 171.9 | 343.4 |

Spawn is cheap. MCP init is the cold-start cost. For Codex, the trace has no turn start spans in this window (gap). Codex spawn and session ready are not separated.

## Errors and failure

| Provider    | Turn failed / terminal turns | Run failed / terminal runs |
| ----------- | ---------------------------- | -------------------------- |
| Claude      | 265 / 7412 = 3.6%            | 311 / 7555 = 4.1%          |
| Codex       | 70 / 775 = 9.0%              | 77 / 658 = 11.7%           |
| Antigravity | 1 / 508 = 0.2%               | 2 / 517 = 0.4%             |

Terminal means completed, failed, interrupted or cancelled.

Failover today: the code search found no cross-provider failover for a failed turn. There is in-provider retry (`ClaudeAdapterV2.completeProviderRetry`, 1693 spans, all under 1 ms) and thread handoff between providers (`handoff` items, 260). The `fallback` names in `apps/server/src/provider/ProviderRegistry.ts` are boot-time provider status, not turn failover.

## Tokens, cache and cost

Per completed turn with complete usage (Claude 6913, Codex 690, Antigravity 366):

| Provider    | Input p50 | Input p95  | Output p50 | Cache hit rate | Cache write p50 |
| ----------- | --------- | ---------- | ---------- | -------------- | --------------- |
| Claude      | 952,694   | 10,871,902 | 3,801      | 98.6%          | 10,913          |
| Codex       | 583,100   | 10,683,439 | 2,386      | 97.6%          | n/a             |
| Antigravity | 126,686   | 235,359    | 10,691     | 94.3%          | n/a             |

- Cache hit rate = cached input / total input. Claude cache writes are 285M of 19.85B input (1.4%).
- Excluding turns with subagents: Claude 98.5%, Codex 97.3%.
- **Cost per turn: gap.** The data has no cost field. Token counts above are the base for a price estimate.

## Injected tokens per turn (Leonidas text)

| Source                                                      | Chars        | Tokens (est.) | Code                                                             |
| ----------------------------------------------------------- | ------------ | ------------- | ---------------------------------------------------------------- |
| Output standard (render contract and reply style)           | 4,921        | 1,230         | `packages/provider-core/src/server/outputStandard.ts`            |
| Runtime instructions (upper bound, file size)               | 6,253        | 1,560         | `packages/provider-core/src/server/runtimeInstructions.ts`       |
| Orchestration instructions (when MCP is on)                 | 6,498        | 1,625         | `packages/provider-core/src/server/orchestrationInstructions.ts` |
| AIOS canon files in the Claude project context              | 20,441       | 5,110         | `AGENTS.md` and files it names (this operator only)              |
| MCP tool names (about 190 Leonidas tools, deferred schemas) | not measured | about 1,500   | `apps/server/src/mcp/McpHttpServer.ts`                           |

Total about 9.5k to 11k tokens for the first call of a session. The smallest clean first turns in the data show 40k to 49k input tokens in total, so Leonidas text is about one fifth, and the Claude Code base prompt and tool list are the rest. After the first call the text is read from cache.

## Leonidas overhead over a raw CLI turn

**Gap.** No existing data compares a Leonidas turn with a raw CLI turn. The reports in `perf/2026-11-05-regression` and `perf/2026-12-18-chat-speed` hold no raw CLI numbers.

Method for a later run (matches the dormant card "Run matched Opus 5.5 latency benchmark: Claude Code vs Leonidas"):

1. Pick one prompt that needs no tools. Use the same model, effort and a fresh session on each side.
2. Raw: `claude -p "<prompt>" --output-format stream-json --verbose --model claude-opus-5-5`. Record time to the `init` event, to the first `text_delta`, and to `result`. Read `usage` from the result.
3. Leonidas: send the same prompt in a new thread. Read `startedAt`, first item `startedAt` and `completedAt` from the turn rows, plus `requested_at` from the run row.
4. Repeat 10 times per side, alternate order, drop the first as warm up. Report p50 and p95 of the difference.
5. Repeat once with a warm session (second turn) to split cold-start cost from per-turn cost.

## Top 5 cuts, ranked by estimated gain

1. **Cut MCP init on cold sessions.** `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts` (around lines 1015 to 1090, `setMcpServers`). Evidence: `mcpInit` p50 22.0 s, p95 71 s, about the whole of `startTurn` (p50 18.9 s). Gain: up to about 20 s on each cold Claude session (18 of 45 starts in 4.75 hours). Start the turn first and attach slow MCP servers after.
2. **Fix the start tail.** `apps/server/src/orchestration-v2/ProviderTurnStartService.ts`. Evidence: `start` p95 172 s, p99 343 s against p50 6 s. Send to turn start is p95 33 s (Claude) and 70 s (Codex). Gain: removes minute-long waits for 5% of turns. First find which part waits (queue, lock or handoff).
3. **Lower the Codex failure rate.** `apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts`. Evidence: 9.0% failed turns and 11.7% failed runs against 3.6% and 4.1% for Claude. Gain: about 5 points fewer lost turns, and no wasted tokens on retries.
4. **Trim Leonidas injected text.** `packages/provider-core/src/server/orchestrationInstructions.ts`, `runtimeInstructions.ts`, `outputStandard.ts`. Evidence: about 4.4k tokens of Leonidas text plus 5.1k of canon on every new session. Gain: 2k to 4k tokens per new session, and a smaller cached prefix. Small cost gain, since the text is cached.
5. **Cut Claude cache writes.** Same files as cut 4, plus the system prompt build in `ClaudeAdapterV2.ts` (around lines 1565 to 1584). Evidence: cache write p50 10.9k tokens per turn, 285M tokens in total, billed above cache read. Gain: keep the prompt prefix stable (no per-turn text such as dates or counts) to cut the writes by an estimated 20% to 50%. The percentage is a guess, not a measurement.

Fix cards for these cuts are not filed here. The brief said not to edit task cards.
