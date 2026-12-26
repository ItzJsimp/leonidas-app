/**
 * Subagent runs for the Subagents page. One read of the stored subagent rows, joined to the
 * parent chat. The status comes from the run events the app stored, never from a guess.
 */
import {
  type CostEstimate,
  SubagentRunsError,
  type SubagentRun,
  type SubagentRunKind,
  type SubagentRunStatus,
  type SubagentRunsInput,
  type SubagentRunsResult,
  type ThreadCostsInput,
  type ThreadCostsResult,
  ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import {
  ACTIVE_RAW_STATUSES,
  cutText,
  decodeRunCursor,
  durationMs,
  encodeRunCursor,
  rawStatusesFor,
  runCostUsd,
  runKind,
  runStatus,
  summaryLine,
} from "./subagentRuns.logic.ts";
import type { TokenRates } from "../usage/usagePricing.ts";

const DEFAULT_LIMIT = 100;
const TASK_CAP = 2_000;
const RESULT_CAP = 8_000;

interface RunRow {
  readonly subagent_id: string;
  readonly thread_id: string;
  readonly parent_title: string | null;
  readonly child_thread_id: string | null;
  readonly origin: string;
  readonly status: string;
  readonly driver: string | null;
  readonly provider_instance_id: string | null;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  readonly updated_at: string;
  readonly sort_key: string;
  readonly title: string | null;
  readonly prompt: string | null;
  readonly prompt_length: number | null;
  readonly result: string | null;
  readonly result_length: number | null;
  readonly model: string | null;
  readonly has_workflow: number;
  readonly child_persona: string | null;
}

interface UsageRow {
  readonly usage_run_id: string | null;
  readonly thread_id: string;
  /** Null for a turn that no stored run owns. */
  readonly run_model: string | null;
  readonly incomplete: number;
  readonly input_tokens: number | null;
  readonly cached_tokens: number | null;
  readonly cache_creation_tokens: number | null;
  readonly output_tokens: number | null;
}

/** Looks up the price of one model. Null means the price table does not know it. */
export type RateFor = (model: string) => Effect.Effect<TokenRates | null>;

export interface SpawnContextInput {
  /** The chat that asks to spawn. */
  readonly threadId: string;
  /** The provider account that would pay for the child. */
  readonly account: string;
  /** Start of the local day, as an ISO time: runs from then on count toward today's spend. */
  readonly sinceIso: string;
  /** Also count today's automation runs. The daily limit sets it, the helper spawn gate does not. */
  readonly includeAutomationRuns?: boolean;
}

export interface SpawnContext {
  /** Runs between the caller and a top-level chat: 0 for a top-level chat, 1 for a child. */
  readonly depth: number;
  /** Runs of this chat that are live now. */
  readonly runningChildren: number;
  /** The caller chat runs an agent file with `canSpawn: true`, so it is an orchestrator. */
  readonly callerCanSpawn: boolean;
  /** Cost of today's runs on the account, in USD. */
  readonly spendUsd: number;
}

/** Median cost of one finished helper run on a model, from the runs that reported tokens and have a price. */
export interface MeasuredModelCost {
  readonly model: string;
  readonly runs: number;
  readonly medianCostUsdPerRun: number;
}

/**
 * What a run with no reported tokens or no price counts toward the daily cap. A guess, not a
 * price: zero let such runs slip past the cap forever.
 * shortcut: one flat guess for every model, replace it with the model's measured median once it has one.
 */
export const UNPRICED_RUN_USD = 0.25;

export class SubagentRuns extends Context.Service<
  SubagentRuns,
  {
    /** `rateFor` prices each run's chat. Without it every cost is null. */
    readonly list: (
      input: SubagentRunsInput,
      rateFor?: RateFor,
    ) => Effect.Effect<SubagentRunsResult, SubagentRunsError>;
    /** What the spawn gate needs about the calling chat and the paying account (ADR-0098). */
    readonly spawnContext: (
      input: SpawnContextInput,
      rateFor?: RateFor,
    ) => Effect.Effect<SpawnContext, SubagentRunsError>;
    /** What one chat cost from its reported tokens, or null with no tokens or no price. */
    readonly threadCost: (
      threadId: string,
      model: string,
      rateFor?: RateFor,
    ) => Effect.Effect<number | null, SubagentRunsError>;
    /** What each chat and every helper under it cost, and one total that counts a chat once. */
    readonly threadCosts: (
      input: ThreadCostsInput,
      rateFor?: RateFor,
    ) => Effect.Effect<ThreadCostsResult, SubagentRunsError>;
    /** Median cost per run for each model, over helper runs that started on or after `sinceIso`. */
    readonly measuredCosts: (
      sinceIso: string,
      rateFor?: RateFor,
    ) => Effect.Effect<ReadonlyArray<MeasuredModelCost>, SubagentRunsError>;
  }
>()("t3/subagents/SubagentRuns") {}

const toSubagentRun = (
  row: RunRow,
  parentRunId: string | null,
  costUsd: number | null,
): SubagentRun => {
  const status: SubagentRunStatus = runStatus(row.status);
  const kind: SubagentRunKind = runKind({
    origin: row.origin,
    hasWorkflow: row.has_workflow === 1,
    persona: row.child_persona,
  });
  const prompt = row.prompt ?? "";
  const result = status === "done" && row.result ? row.result : null;
  const promptCut = cutText(prompt, TASK_CAP, row.prompt_length ?? prompt.length);
  const resultCut =
    result === null ? null : cutText(result, RESULT_CAP, row.result_length ?? result.length);
  const endedAt = status === "running" || status === "waiting" ? null : row.completed_at;
  return {
    id: row.subagent_id,
    kind,
    agentName: row.child_persona,
    parent: {
      id: ThreadId.make(row.thread_id),
      title: row.parent_title ?? "Untitled chat",
    },
    childThreadId: row.child_thread_id === null ? null : ThreadId.make(row.child_thread_id),
    provider: row.driver ?? row.provider_instance_id ?? "unknown",
    account: row.provider_instance_id,
    model: row.model,
    parentRunId,
    costUsd,
    status,
    rawStatus: row.status,
    startedAt: row.started_at,
    endedAt,
    durationMs: durationMs(row.started_at, endedAt),
    summary: summaryLine(row.title, prompt),
    task: promptCut.text,
    result: resultCut?.text ?? null,
    truncated: promptCut.truncated || (resultCut?.truncated ?? false),
    // The app owns the child chat of its own subagents, so Stop reaches them. A provider-native
    // subagent runs inside the provider's turn and has no cancel path here.
    canStop:
      row.origin === "app_owned" &&
      row.child_thread_id !== null &&
      (status === "running" || status === "waiting"),
  };
};

/**
 * Token sums per chat and per model its runs used, because a chat can change model midway.
 * With `runIds`, only those runs count and each gets its own sum.
 */
const readUsage = (
  sql: SqlClient.SqlClient,
  threadIds: ReadonlyArray<string>,
  runIds?: ReadonlyArray<string>,
) =>
  threadIds.length === 0
    ? Effect.succeed<ReadonlyArray<UsageRow>>([])
    : sql<UsageRow>`
        SELECT turn.thread_id,
          ${runIds === undefined ? sql`NULL` : sql`attempt.run_id`} AS usage_run_id,
          json_extract(run.payload_json, '$.modelSelection.model') AS run_model,
          SUM(json_extract(turn.payload_json, '$.turnTokenUsage.inputTokens')) AS input_tokens,
          SUM(json_extract(turn.payload_json, '$.turnTokenUsage.cachedInputTokens')) AS cached_tokens,
          SUM(json_extract(turn.payload_json, '$.turnTokenUsage.cacheCreationTokens')) AS cache_creation_tokens,
          SUM(json_extract(turn.payload_json, '$.turnTokenUsage.outputTokens')) AS output_tokens,
          -- A live turn reports at its end. An ended turn without a full count hides some cost, and
          -- so does a turn with the provider's own subagents: the count covers the main agent only.
          MAX(
            turn.status NOT IN ('pending', 'running')
            AND (
              COALESCE(json_extract(turn.payload_json, '$.turnTokenUsage.usageStatus'), '') <> 'complete'
              OR COALESCE(json_extract(turn.payload_json, '$.turnTokenUsage.hasSubagents'), 0) = 1
            )
          ) AS incomplete
        FROM orchestration_v2_projection_provider_turns AS turn
        LEFT JOIN orchestration_v2_projection_run_attempts AS attempt
          ON attempt.attempt_id = turn.run_attempt_id
        LEFT JOIN orchestration_v2_projection_runs AS run ON run.run_id = attempt.run_id
        WHERE turn.thread_id IN ${sql.in(threadIds)}
          ${runIds === undefined ? sql`` : sql`AND attempt.run_id IN ${sql.in(runIds)}`}
        GROUP BY turn.thread_id, usage_run_id, run_model
      `;

const readRates = Effect.fnUntraced(function* (
  models: ReadonlyArray<string | null>,
  rateFor: RateFor | undefined,
) {
  const rates = new Map<string, TokenRates | null>(
    rateFor === undefined
      ? []
      : yield* Effect.forEach(new Set(models.filter((model) => model !== null)), (model) =>
          rateFor(model).pipe(Effect.map((rate) => [model, rate] as const)),
        ),
  );
  return (model: string | null) => (model === null ? null : (rates.get(model) ?? null));
});

/** One chat's cost. Null when no part of it has both tokens and a price. */
const priceUsage = (
  usage: ReadonlyArray<UsageRow>,
  fallbackModel: string | null,
  rateOf: (model: string | null) => TokenRates | null,
): CostEstimate => {
  let usd: number | null = null;
  let partial = false;
  for (const row of usage) {
    const cost = runCostUsd(
      {
        input: row.input_tokens,
        cachedInput: row.cached_tokens,
        cacheCreation: row.cache_creation_tokens,
        output: row.output_tokens,
      },
      rateOf(row.run_model ?? fallbackModel),
    );
    if (cost !== null) usd = (usd ?? 0) + cost;
    const unpriced = cost === null && (row.input_tokens !== null || row.output_tokens !== null);
    if (unpriced || row.incomplete === 1) partial = true;
  }
  return { usd, partial };
};

const addCosts = (costs: ReadonlyArray<CostEstimate>): CostEstimate => ({
  usd: costs.reduce<number | null>(
    (sum, cost) => (cost.usd === null ? sum : (sum ?? 0) + cost.usd),
    null,
  ),
  partial: costs.some((cost) => cost.partial),
});

/**
 * Prices each run's child chat from the tokens its turns reported. One small read for the given
 * rows only. A run with no reported tokens, or a model with no price, costs null: never zero.
 */
const priceChildren = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  rows: ReadonlyArray<{ readonly child_thread_id: string | null; readonly model: string | null }>,
  rateFor: RateFor | undefined,
) {
  const usageRows = yield* readUsage(
    sql,
    rows.flatMap((row) => (row.child_thread_id === null ? [] : [row.child_thread_id])),
  );
  const usageByThread = Map.groupBy(usageRows, (row) => row.thread_id);
  const rateOf = yield* readRates(
    [...rows.map((row) => row.model), ...usageRows.map((row) => row.run_model)],
    rateFor,
  );
  return (row: {
    readonly child_thread_id: string | null;
    readonly model: string | null;
  }): number | null => {
    const usage = row.child_thread_id === null ? undefined : usageByThread.get(row.child_thread_id);
    return usage === undefined ? null : priceUsage(usage, row.model, rateOf).usd;
  };
});

/**
 * What the automation runs of one account cost since `sinceIso`. A run posts into a chat that may
 * be old, so only that run's turns count. A helper chat that is already counted is left out.
 */
const automationSpend = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  input: SpawnContextInput,
  countedThreads: ReadonlySet<string>,
  rateFor: RateFor | undefined,
) {
  // The id range is a primary key search. CROSS JOIN keeps SQLite from scanning the runs table.
  // shortcut: reads every automation message ever sent, add a date index when that gets slow.
  const rows = yield* sql<{
    readonly run_id: string;
    readonly thread_id: string;
    readonly model: string | null;
  }>`
    SELECT run.run_id, run.thread_id,
      json_extract(run.payload_json, '$.modelSelection.model') AS model
    FROM orchestration_v2_projection_messages AS message
    CROSS JOIN orchestration_v2_projection_runs AS run ON run.run_id = message.run_id
    WHERE message.message_id >= 'scheduled-task-message:'
      AND message.message_id < 'scheduled-task-message;'
      AND run.requested_at >= ${input.sinceIso}
      AND run.provider_instance_id = ${input.account}
      AND json_extract(run.payload_json, '$.userMessageId') = message.message_id
  `;
  const runs = rows.filter((row) => !countedThreads.has(row.thread_id));
  if (runs.length === 0) return 0;
  const usage = yield* readUsage(
    sql,
    [...new Set(runs.map((row) => row.thread_id))],
    runs.map((row) => row.run_id),
  );
  const usageOf = Map.groupBy(usage, (row) => row.usage_run_id);
  const rateOf = yield* readRates(
    [...runs.map((row) => row.model), ...usage.map((row) => row.run_model)],
    rateFor,
  );
  return runs.reduce(
    (sum, row) =>
      sum + (priceUsage(usageOf.get(row.run_id) ?? [], row.model, rateOf).usd ?? UNPRICED_RUN_USD),
    0,
  );
});

const medianOf = (values: ReadonlyArray<number>): number => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = (input: SubagentRunsInput, rateFor?: RateFor) =>
    Effect.gen(function* () {
      const limit = input.limit ?? DEFAULT_LIMIT;
      const active = input.scope === "running";
      const statuses = input.status === undefined ? null : rawStatusesFor(input.status);
      const cursor = decodeRunCursor(input.cursor);
      const query = input.query?.trim().toLowerCase() ?? "";
      const sortExpr = active
        ? sql`COALESCE(s.started_at, s.updated_at)`
        : sql`COALESCE(s.completed_at, s.updated_at)`;
      const rows = yield* sql<RunRow>`
        SELECT
          s.subagent_id,
          s.thread_id,
          parent.title AS parent_title,
          s.child_thread_id,
          s.origin,
          s.status,
          COALESCE(s.driver, json_extract(s.payload_json, '$.driver')) AS driver,
          s.provider_instance_id,
          s.started_at,
          s.completed_at,
          s.updated_at,
          ${sortExpr} AS sort_key,
          json_extract(s.payload_json, '$.title') AS title,
          substr(json_extract(s.payload_json, '$.prompt'), 1, ${TASK_CAP}) AS prompt,
          length(json_extract(s.payload_json, '$.prompt')) AS prompt_length,
          substr(json_extract(s.payload_json, '$.result'), 1, ${RESULT_CAP}) AS result,
          length(json_extract(s.payload_json, '$.result')) AS result_length,
          COALESCE(
            json_extract(s.payload_json, '$.model'),
            json_extract(s.payload_json, '$.modelSelection.model'),
            json_extract(child.payload_json, '$.modelSelection.model')
          ) AS model,
          json_type(s.payload_json, '$.workflow') IS NOT NULL AS has_workflow,
          json_extract(child.payload_json, '$.persona.name') AS child_persona
        FROM orchestration_v2_projection_subagents AS s
        JOIN orchestration_v2_projection_threads AS parent
          ON parent.thread_id = s.thread_id AND parent.deleted_at IS NULL
        LEFT JOIN orchestration_v2_projection_threads AS child
          ON child.thread_id = s.child_thread_id
        WHERE ${active ? sql`s.status IN ${sql.in(ACTIVE_RAW_STATUSES)}` : sql`s.status NOT IN ${sql.in(ACTIVE_RAW_STATUSES)}`}
          ${statuses === null ? sql`` : sql`AND s.status IN ${sql.in(statuses)}`}
          ${input.parentThreadId === undefined ? sql`` : sql`AND s.thread_id = ${input.parentThreadId}`}
          ${
            query === ""
              ? sql``
              : sql`AND instr(lower(COALESCE(json_extract(s.payload_json, '$.title'), '') || ' ' || COALESCE(substr(json_extract(s.payload_json, '$.prompt'), 1, 500), '') || ' ' || COALESCE(parent.title, '')), ${query}) > 0`
          }
          ${
            cursor === null
              ? sql``
              : sql`AND (${sortExpr} < ${cursor.sortKey}
                  OR (${sortExpr} = ${cursor.sortKey} AND s.subagent_id > ${cursor.id}))`
          }
        ORDER BY sort_key DESC, s.subagent_id ASC
        LIMIT ${limit + 1}
      `;
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      const counted = yield* sql<{ readonly count: number }>`
        SELECT COUNT(*) AS count
        FROM orchestration_v2_projection_subagents AS s
        JOIN orchestration_v2_projection_threads AS parent
          ON parent.thread_id = s.thread_id AND parent.deleted_at IS NULL
        WHERE s.status IN ${sql.in(ACTIVE_RAW_STATUSES)}
      `;
      // Cost and parent links come from small reads of this page only, never a table scan.
      const costOf = yield* priceChildren(sql, page, rateFor);
      const parentThreadIds = [...new Set(page.map((row) => row.thread_id))];
      const parentRows =
        parentThreadIds.length === 0
          ? []
          : yield* sql<{ readonly child_thread_id: string; readonly subagent_id: string }>`
              SELECT child_thread_id, MIN(subagent_id) AS subagent_id
              FROM orchestration_v2_projection_subagents
              WHERE child_thread_id IN ${sql.in(parentThreadIds)}
              GROUP BY child_thread_id
            `;
      const parentRunByThread = new Map(
        parentRows.map((row) => [row.child_thread_id, row.subagent_id]),
      );
      return {
        runs: page.map((row) =>
          toSubagentRun(row, parentRunByThread.get(row.thread_id) ?? null, costOf(row)),
        ),
        nextCursor:
          rows.length > limit && last !== undefined
            ? encodeRunCursor(last.sort_key, last.subagent_id)
            : null,
        runningCount: counted[0]?.count ?? 0,
      } satisfies SubagentRunsResult;
    }).pipe(Effect.mapError((cause) => new SubagentRunsError({ cause })));

  const spawnContext = (input: SpawnContextInput, rateFor?: RateFor) =>
    Effect.gen(function* () {
      // Each hop is a run whose child chat is the current chat: the hops count the caller's depth.
      const depthRows = yield* sql<{ readonly depth: number }>`
        WITH RECURSIVE up(thread_id, depth) AS (
          SELECT ${input.threadId}, 0
          UNION ALL
          SELECT s.thread_id, up.depth + 1
          FROM orchestration_v2_projection_subagents AS s
          JOIN up ON s.child_thread_id = up.thread_id
          WHERE up.depth < 3
        )
        SELECT MAX(depth) AS depth FROM up
      `;
      const runningRows = yield* sql<{ readonly count: number }>`
        SELECT COUNT(*) AS count
        FROM orchestration_v2_projection_subagents
        WHERE thread_id = ${input.threadId} AND status IN ${sql.in(ACTIVE_RAW_STATUSES)}
      `;
      const callerRows = yield* sql<{ readonly can_spawn: number | null }>`
        SELECT json_extract(payload_json, '$.persona.canSpawn') AS can_spawn
        FROM orchestration_v2_projection_threads
        WHERE thread_id = ${input.threadId}
      `;
      // DISTINCT: a retried delegate task adds a second row for the same child chat.
      const today = yield* sql<{ readonly child_thread_id: string; readonly model: string | null }>`
        SELECT DISTINCT s.child_thread_id,
          COALESCE(
            json_extract(s.payload_json, '$.model'),
            json_extract(s.payload_json, '$.modelSelection.model'),
            json_extract(child.payload_json, '$.modelSelection.model')
          ) AS model
        FROM orchestration_v2_projection_subagents AS s
        LEFT JOIN orchestration_v2_projection_threads AS child ON child.thread_id = s.child_thread_id
        WHERE s.provider_instance_id = ${input.account}
          AND s.child_thread_id IS NOT NULL
          AND COALESCE(s.started_at, s.updated_at) >= ${input.sinceIso}
      `;
      const costOf = yield* priceChildren(sql, today, rateFor);
      const automationUsd = input.includeAutomationRuns
        ? yield* automationSpend(
            sql,
            input,
            new Set(today.map((row) => row.child_thread_id)),
            rateFor,
          )
        : 0;
      return {
        depth: depthRows[0]?.depth ?? 0,
        runningChildren: runningRows[0]?.count ?? 0,
        callerCanSpawn: callerRows[0]?.can_spawn === 1,
        spendUsd: today.reduce(
          (sum, row) => sum + (costOf(row) ?? UNPRICED_RUN_USD),
          automationUsd,
        ),
      } satisfies SpawnContext;
    }).pipe(Effect.mapError((cause) => new SubagentRunsError({ cause })));

  const measuredCosts = Effect.fn("SubagentRuns.measuredCosts")(
    function* (sinceIso: string, rateFor?: RateFor) {
      const finished = yield* sql<{
        readonly child_thread_id: string;
        readonly model: string | null;
      }>`
        SELECT DISTINCT s.child_thread_id,
          COALESCE(
            json_extract(s.payload_json, '$.model'),
            json_extract(s.payload_json, '$.modelSelection.model'),
            json_extract(child.payload_json, '$.modelSelection.model')
          ) AS model
        FROM orchestration_v2_projection_subagents AS s
        LEFT JOIN orchestration_v2_projection_threads AS child ON child.thread_id = s.child_thread_id
        WHERE s.child_thread_id IS NOT NULL
          AND s.status = 'completed'
          AND COALESCE(s.started_at, s.updated_at) >= ${sinceIso}
      `;
      const costOf = yield* priceChildren(sql, finished, rateFor);
      const byModel = new Map<string, number[]>();
      for (const row of finished) {
        const cost = costOf(row);
        if (row.model === null || cost === null) continue;
        byModel.set(row.model, [...(byModel.get(row.model) ?? []), cost]);
      }
      return [...byModel].map(([model, costs]) => ({
        model,
        runs: costs.length,
        medianCostUsdPerRun: medianOf(costs),
      }));
    },
    Effect.mapError((cause) => new SubagentRunsError({ cause })),
  );

  const threadCost = Effect.fn("SubagentRuns.threadCost")(
    function* (threadId: string, model: string, rateFor?: RateFor) {
      const costOf = yield* priceChildren(sql, [{ child_thread_id: threadId, model }], rateFor);
      return costOf({ child_thread_id: threadId, model });
    },
    Effect.mapError((cause) => new SubagentRunsError({ cause })),
  );

  const threadCosts = Effect.fn("SubagentRuns.threadCosts")(
    function* (input: ThreadCostsInput, rateFor?: RateFor) {
      // UNION drops repeats, so a chat that shows up twice is read once and a loop ends.
      const tree = yield* sql<{ readonly thread_id: string; readonly parent_id: string | null }>`
        WITH RECURSIVE tree(thread_id, parent_id) AS (
          SELECT thread_id, NULL FROM orchestration_v2_projection_threads
          WHERE thread_id IN ${sql.in(input.threadIds)}
          UNION
          SELECT s.child_thread_id, s.thread_id
          FROM orchestration_v2_projection_subagents AS s
          JOIN tree ON s.thread_id = tree.thread_id
          WHERE s.child_thread_id IS NOT NULL
        )
        SELECT thread_id, parent_id FROM tree
      `;
      const ids = [...new Set(tree.map((row) => row.thread_id))];
      if (ids.length === 0) return { threads: [], total: { usd: null, partial: false } };
      const usage = yield* readUsage(sql, ids);
      const threadModels = yield* sql<{
        readonly thread_id: string;
        readonly model: string | null;
      }>`
        SELECT thread_id, json_extract(payload_json, '$.modelSelection.model') AS model
        FROM orchestration_v2_projection_threads
        WHERE thread_id IN ${sql.in(ids)}
      `;
      const modelOf = new Map(threadModels.map((row) => [row.thread_id, row.model]));
      const usageOf = Map.groupBy(usage, (row) => row.thread_id);
      const rateOf = yield* readRates(
        [...modelOf.values(), ...usage.map((row) => row.run_model)],
        rateFor,
      );
      const own = new Map(
        ids.map((id) => [id, priceUsage(usageOf.get(id) ?? [], modelOf.get(id) ?? null, rateOf)]),
      );
      const childrenOf = Map.groupBy(
        tree.filter((row) => row.parent_id !== null),
        (row) => row.parent_id,
      );
      const withHelpers = (root: string) => {
        // A Set grows while it is walked, so this visits each chat under the root once.
        const seen = new Set([root]);
        for (const id of seen) for (const row of childrenOf.get(id) ?? []) seen.add(row.thread_id);
        return addCosts([...seen].map((id) => own.get(id)!));
      };
      return {
        threads: ids.map((id) => ({
          threadId: ThreadId.make(id),
          own: own.get(id)!,
          withHelpers: withHelpers(id),
        })),
        total: addCosts([...own.values()]),
      };
    },
    Effect.mapError((cause) => new SubagentRunsError({ cause })),
  );

  return SubagentRuns.of({ list, spawnContext, measuredCosts, threadCost, threadCosts });
});

export const layer = Layer.effect(SubagentRuns, make);
