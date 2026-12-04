import {
  IsoDateTime,
  OrchestrationThreadSearchSource,
  type OrchestrationSearchThreadsInput,
  type OrchestrationSearchThreadsResult,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlSchema from "effect/sql/SqlSchema";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { findThreadSearchOccurrences, parseThreadSearch } from "@t3tools/shared/threadSearch";

export class ThreadSearchError extends Schema.TaggedError<ThreadSearchError>()(
  "ThreadSearchError",
  {
    operation: Schema.Literals(["query", "decode"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Thread search ${this.operation} failed.`;
  }
}

// The trigram tokenizer cannot match a term shorter than this.
const FTS_MIN_TERM_LENGTH = 3;

const SearchRequest = Schema.Struct({
  // Set when at least one term is long enough for the index; null means scan with LIKE.
  ftsMatch: Schema.NullOr(Schema.String),
  likeTerms: Schema.Array(Schema.Struct({ pattern: Schema.String, negated: Schema.Boolean })),
  projectIds: Schema.NullOr(Schema.Array(Schema.String)),
  after: Schema.NullOr(Schema.String),
  before: Schema.NullOr(Schema.String),
  includeArchived: Schema.Boolean,
  limit: Schema.Int,
});
const SearchRow = Schema.Struct({
  threadId: ThreadId,
  projectId: ProjectId,
  source: OrchestrationThreadSearchSource,
  matchText: Schema.String,
  messageCreatedAt: Schema.NullOr(IsoDateTime),
  matchCount: Schema.Int,
  secondSource: Schema.NullOr(OrchestrationThreadSearchSource),
  secondText: Schema.NullOr(Schema.String),
});

function escapeLikePattern(value: string): string {
  return value.replaceAll("!", "!!").replaceAll("%", "!%").replaceAll("_", "!_");
}

function buildSearchSnippet(text: string, terms: readonly string[]): string {
  const normalizedText = text.replace(/\s+/g, " ").trim();
  if (normalizedText.length <= 240) {
    return normalizedText;
  }
  const matchIndex = Math.min(
    ...terms.map((term) => findThreadSearchOccurrences(normalizedText, term)[0] ?? Infinity),
  );
  const bodyLength = 236;
  const idealStart = Number.isFinite(matchIndex) ? Math.max(0, matchIndex - 72) : 0;
  const start = Math.min(idealStart, normalizedText.length - bodyLength);
  const end = Math.min(normalizedText.length, start + bodyLength);
  return `${start > 0 ? "…" : ""}${normalizedText.slice(start, end)}${
    end < normalizedText.length ? "…" : ""
  }`;
}

/** Quote every term so user text can never be read as FTS5 syntax. */
function buildFtsMatch(terms: ReadonlyArray<{ text: string; negated: boolean }>): string | null {
  const quote = (text: string) => `"${text}"`;
  const wanted = terms.filter(
    (term) => !term.negated && [...term.text].length >= FTS_MIN_TERM_LENGTH,
  );
  if (wanted.length === 0) return null;
  const excluded = terms.filter(
    (term) => term.negated && [...term.text].length >= FTS_MIN_TERM_LENGTH,
  );
  return [
    `(${wanted.map((term) => quote(term.text)).join(" AND ")})`,
    ...excluded.map((term) => `NOT ${quote(term.text)}`),
  ].join(" ");
}

export class ThreadSearch extends Context.Service<
  ThreadSearch,
  {
    readonly search: (
      input: OrchestrationSearchThreadsInput,
    ) => Effect.Effect<OrchestrationSearchThreadsResult, ThreadSearchError>;
  }
>()("t3/orchestration-v2/ThreadSearch") {}

/** @public Service construction is part of the canonical Effect module API. */
export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const searchRows = SqlSchema.findAll({
    Request: SearchRequest,
    Result: SearchRow,
    execute: (request) => {
      const likeFilters = request.likeTerms.map((term) =>
        term.negated
          ? sql`match_text NOT LIKE ${term.pattern} ESCAPE '!'`
          : sql`match_text LIKE ${term.pattern} ESCAPE '!'`,
      );
      // Index path: bm25 relevance, best first. Scan path (every term is shorter than
      // the index can match): user messages first, as before.
      const hits =
        request.ftsMatch !== null
          ? sql`
              SELECT
                rowid AS rid,
                text AS match_text,
                bm25(orchestration_v2_message_search) AS score
              FROM orchestration_v2_message_search
              WHERE orchestration_v2_message_search MATCH ${request.ftsMatch}
            `
          : sql`
              SELECT rid, match_text, score
              FROM (
                SELECT
                  rowid AS rid,
                  json_extract(payload_json, '$.text') AS match_text,
                  CASE role WHEN 'user' THEN 0.0 ELSE 1.0 END AS score
                FROM orchestration_v2_projection_messages
                WHERE streaming = 0 AND role IN ('user', 'assistant')
              )
              WHERE ${sql.and(likeFilters)}
            `;
      return sql`
        -- MATERIALIZED keeps bm25() in the context of its own MATCH query.
        WITH hits AS MATERIALIZED (${hits}),
        candidate AS (
          SELECT
            threads.thread_id,
            threads.project_id,
            messages.role,
            hits.match_text,
            hits.score,
            messages.created_at AS message_created_at,
            messages.message_id,
            threads.updated_at AS thread_updated_at
          FROM hits
          INNER JOIN orchestration_v2_projection_messages AS messages
            ON messages.rowid = hits.rid
          INNER JOIN orchestration_v2_projection_threads AS threads
            ON threads.thread_id = messages.thread_id
          INNER JOIN projection_projects AS projects
            ON projects.project_id = threads.project_id
          WHERE ${sql.and([
            sql`threads.deleted_at IS NULL`,
            sql`projects.deleted_at IS NULL`,
            sql`messages.streaming = 0`,
            sql`messages.role IN ('user', 'assistant')`,
            ...(request.includeArchived ? [] : [sql`threads.archived_at IS NULL`]),
            ...(request.projectIds === null
              ? []
              : [sql.in("threads.project_id", request.projectIds)]),
            ...(request.after === null ? [] : [sql`messages.created_at >= ${request.after}`]),
            ...(request.before === null ? [] : [sql`messages.created_at < ${request.before}`]),
            // Short terms the index cannot match are checked on the few rows it found.
            ...(request.ftsMatch === null ? [] : likeFilters),
          ])}
        ),
        -- Pick the page of threads first, then rank messages only inside those threads.
        -- Windowing every candidate message made the query about 3x slower.
        top AS (
          SELECT
            thread_id,
            MIN(score) AS best_score,
            MAX(thread_updated_at) AS thread_updated_at,
            COUNT(*) AS match_count
          FROM candidate
          GROUP BY thread_id
          ORDER BY best_score ASC, thread_updated_at DESC, thread_id ASC
          LIMIT ${request.limit}
        ),
        ranked AS (
          SELECT
            candidate.thread_id,
            candidate.project_id,
            candidate.role AS source,
            candidate.match_text,
            candidate.message_created_at,
            top.best_score,
            top.thread_updated_at,
            top.match_count,
            ROW_NUMBER() OVER thread_matches AS thread_match_rank,
            LEAD(candidate.role) OVER thread_matches AS second_source,
            LEAD(candidate.match_text) OVER thread_matches AS second_text
          FROM candidate
          INNER JOIN top ON top.thread_id = candidate.thread_id
          WINDOW thread_matches AS (
            PARTITION BY candidate.thread_id
            ORDER BY
              candidate.score ASC,
              candidate.message_created_at DESC,
              candidate.message_id ASC
          )
        )
        SELECT
          thread_id AS "threadId",
          project_id AS "projectId",
          source,
          match_text AS "matchText",
          message_created_at AS "messageCreatedAt",
          match_count AS "matchCount",
          second_source AS "secondSource",
          second_text AS "secondText"
        FROM ranked
        WHERE thread_match_rank = 1
        ORDER BY best_score ASC, thread_updated_at DESC, thread_id ASC
      `;
    },
  });

  const search: ThreadSearch["Service"]["search"] = Effect.fn("ThreadSearch.search")(
    function* (input) {
      // The scan reads every message, so run it on the reader worker rather
      // than the event loop.
      if (input.projectIds?.length === 0) return { matches: [] };
      const terms = parseThreadSearch(input.query);
      const likePattern = (text: string) => `%${escapeLikePattern(text)}%`;
      const ftsMatch = buildFtsMatch(terms);
      const rows = yield* sql
        .withTransaction(
          searchRows({
            ftsMatch,
            // With the index, only terms it cannot match go to LIKE; without it, all do.
            likeTerms: terms
              .filter((term) => ftsMatch === null || [...term.text].length < FTS_MIN_TERM_LENGTH)
              .map((term) => ({ pattern: likePattern(term.text), negated: term.negated })),
            projectIds: input.projectIds ?? null,
            after: input.after ?? null,
            before: input.before ?? null,
            includeArchived: input.includeArchived ?? false,
            limit: input.limit ?? 50,
          }),
        )
        .pipe(
          NodeSqliteClient.readOnly,
          Effect.mapError(
            (cause) =>
              new ThreadSearchError({
                operation: Schema.isSchemaError(cause) ? "decode" : "query",
                cause,
              }),
          ),
        );
      const wanted = terms.filter((term) => !term.negated).map((term) => term.text);
      return {
        matches: rows.map((row) => ({
          threadId: row.threadId,
          projectId: row.projectId,
          source: row.source,
          snippet: buildSearchSnippet(row.matchText, wanted),
          messageCreatedAt: row.messageCreatedAt,
          matchCount: row.matchCount,
          ...(row.secondSource !== null && row.secondText !== null
            ? {
                secondMatch: {
                  source: row.secondSource,
                  snippet: buildSearchSnippet(row.secondText, wanted),
                },
              }
            : {}),
        })),
      };
    },
  );

  return ThreadSearch.of({ search });
});

export const layer = Layer.effect(ThreadSearch, make);
