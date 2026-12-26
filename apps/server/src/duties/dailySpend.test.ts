import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as SubagentRuns from "../subagents/SubagentRuns.ts";
import type * as UsageService from "../usage/UsageService.ts";
import { readDollarsToday } from "./dailySpend.ts";

// Local midnight is always less than 24 hours before NOW, in every time zone.
const NOW = Date.UTC(2026, 9, 20, 12);
const TODAY = "2026-10-20T12:00:00.000Z";
const YESTERDAY = "2026-10-19T12:00:00.000Z";

const usageService = {
  rateFor: () =>
    Effect.succeed({
      inputCostPerToken: 1e-6,
      outputCostPerToken: 0,
      cacheReadCostPerToken: 0,
      cacheCreationCostPerToken: 0,
      fast: null,
      ultrafast: null,
    }),
} as unknown as UsageService.UsageService["Service"];

/** One run, started by the message `messageId`, with a turn of `millions` dollars when given. */
const addRun = (
  sql: SqlClient.SqlClient,
  input: {
    readonly id: string;
    readonly thread?: string;
    readonly account?: string;
    readonly at?: string;
    readonly messageId?: string;
    readonly millions?: number;
  },
) =>
  Effect.gen(function* () {
    const thread = input.thread ?? "chat";
    const account = input.account ?? "claude";
    const at = input.at ?? TODAY;
    const messageId = input.messageId ?? `scheduled-task-message:task:${input.id}:scheduled`;
    yield* sql`
      INSERT INTO orchestration_v2_projection_runs
        (run_id, thread_id, ordinal, provider, provider_instance_id, status, requested_at, payload_json)
      VALUES (${input.id}, ${thread}, (SELECT COUNT(*) FROM orchestration_v2_projection_runs), 'claude',
        ${account}, 'completed', ${at},
        ${JSON.stringify({ userMessageId: messageId, modelSelection: { model: "m" } })})
    `;
    yield* sql`
      INSERT INTO orchestration_v2_projection_messages
        (message_id, thread_id, run_id, role, streaming, created_at, updated_at, payload_json)
      VALUES (${messageId}, ${thread}, ${input.id}, 'user', 0, ${at}, ${at}, '{}')
    `;
    if (input.millions === undefined) return;
    yield* sql`
      INSERT INTO orchestration_v2_projection_run_attempts
        (attempt_id, thread_id, run_id, attempt_ordinal, root_node_id, provider, provider_thread_id, status, payload_json)
      VALUES (${`${input.id}-a`}, ${thread}, ${input.id}, 1, 'node', 'claude', 'pt', 'completed', '{}')
    `;
    yield* sql`
      INSERT INTO orchestration_v2_projection_provider_turns
        (provider_turn_id, thread_id, provider_thread_id, node_id, run_attempt_id, ordinal, status, payload_json)
      VALUES (${`${input.id}-t`}, ${thread}, 'pt', 'node', ${`${input.id}-a`},
        (SELECT COUNT(*) FROM orchestration_v2_projection_provider_turns), 'completed',
        ${JSON.stringify({
          turnTokenUsage: {
            usageStatus: "complete",
            inputTokens: input.millions * 1_000_000,
            outputTokens: 0,
          },
        })})
    `;
  });

const spent = Effect.gen(function* () {
  const subagentRuns = yield* SubagentRuns.SubagentRuns;
  return yield* readDollarsToday(
    { subagentRuns, usageService },
    { threadId: "task", account: "claude", nowMs: NOW },
  );
});

const database = Layer.provideMerge(SubagentRuns.layer, SqlitePersistence.layerMemory);

it.effect("counts today's automation runs on the account, and nothing else in the chat", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* addRun(sql, { id: "today", millions: 2 });
    yield* addRun(sql, { id: "unpriced" });
    yield* addRun(sql, { id: "yesterday", at: YESTERDAY, millions: 4 });
    yield* addRun(sql, { id: "other", account: "codex", millions: 8 });
    yield* addRun(sql, { id: "typed", messageId: "user-message", millions: 16 });
    expect(yield* spent).toBeCloseTo(2 + SubagentRuns.UNPRICED_RUN_USD, 9);
  }).pipe(Effect.provide(database)),
);

it.effect("counts a helper of an automation run once", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* addRun(sql, { id: "parent", millions: 1 });
    // An automation can also post into a helper chat, which already counts as a whole.
    yield* addRun(sql, { id: "child", thread: "helper", millions: 2 });
    yield* sql`
      INSERT INTO orchestration_v2_projection_subagents
        (subagent_id, thread_id, parent_node_id, provider, driver, provider_instance_id, child_thread_id, origin, status, started_at, updated_at, payload_json)
      VALUES ('s1', 'chat', 'node', 'claude', 'claude', 'claude', 'helper', 'app_owned', 'completed', ${TODAY}, ${TODAY}, '{}')
    `;
    expect(yield* spent).toBeCloseTo(3, 9);
  }).pipe(Effect.provide(database)),
);
