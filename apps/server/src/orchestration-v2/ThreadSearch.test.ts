import { assert, it } from "@effect/vitest";
import {
  EventId,
  MessageId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type OrchestrationV2DomainEvent,
} from "@t3tools/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProjectStore from "./ProjectStore.ts";
import * as ThreadSearch from "./ThreadSearch.ts";

const layerTest = Layer.mergeAll(
  ThreadSearch.layer,
  ProjectionStore.layer,
  ProjectStore.layer,
).pipe(Layer.provideMerge(SqlitePersistence.layerMemory));

const providerInstanceId = ProviderInstanceId.make("codex");
const at = (minute: number) => DateTime.makeUnsafe(Date.UTC(2026, 8, 27, 0, minute));

const createProject = (projectId: ProjectId) =>
  Effect.flatMap(ProjectStore.ProjectStoreV2, (projects) =>
    projects.apply({
      sequence: 0,
      eventId: EventId.make(`created:${projectId}`),
      aggregateKind: "project",
      aggregateId: projectId,
      occurredAt: DateTime.formatIso(at(0)),
      commandId: null,
      causationEventId: null,
      correlationId: null,
      metadata: {},
      type: "project.created",
      payload: {
        projectId,
        title: projectId,
        workspaceRoot: `/work/${projectId}`,
        defaultModelSelection: null,
        scripts: [],
        createdAt: DateTime.formatIso(at(0)),
        updatedAt: DateTime.formatIso(at(0)),
      },
    }),
  );

const thread = (
  threadId: ThreadId,
  projectId: ProjectId,
  overrides: { readonly archivedAt?: DateTime.Utc; readonly deletedAt?: DateTime.Utc } = {},
): OrchestrationV2DomainEvent => ({
  id: EventId.make(`created:${threadId}`),
  type: "thread.created",
  threadId,
  providerInstanceId,
  occurredAt: at(0),
  payload: {
    createdBy: "user",
    creationSource: "web",
    id: threadId,
    projectId,
    title: threadId,
    providerInstanceId,
    modelSelection: { instanceId: providerInstanceId, model: "gpt-5" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    activeProviderThreadId: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
    forkedFrom: null,
    createdAt: at(0),
    updatedAt: at(0),
    archivedAt: overrides.archivedAt ?? null,
    settledOverride: null,
    settledAt: null,
    lastVisitedAt: null,
    deletedAt: overrides.deletedAt ?? null,
  },
});

const message = (
  threadId: ThreadId,
  id: string,
  role: "user" | "assistant" | "system",
  text: string,
  options: { readonly minute?: number; readonly streaming?: boolean } = {},
): OrchestrationV2DomainEvent => ({
  id: EventId.make(`message:${id}`),
  type: "message.updated",
  threadId,
  providerInstanceId,
  occurredAt: at(options.minute ?? 1),
  payload: {
    createdBy: role === "user" ? "user" : "agent",
    creationSource: role === "user" ? "web" : "provider",
    id: MessageId.make(id),
    threadId,
    runId: null,
    nodeId: null,
    role,
    text,
    attachments: [],
    streaming: options.streaming ?? false,
    createdAt: at(options.minute ?? 1),
    updatedAt: at(options.minute ?? 1),
  },
});

it.layer(layerTest)("ThreadSearch", (it) => {
  it.effect("returns one finished user or assistant match per active thread", () =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const project = ProjectId.make("project:search");
      const deletedProject = ProjectId.make("project:search-deleted");
      yield* createProject(project);
      yield* createProject(deletedProject);
      yield* Effect.flatMap(ProjectStore.ProjectStoreV2, (projects) =>
        projects.apply({
          sequence: 0,
          eventId: EventId.make("deleted:project"),
          aggregateKind: "project",
          aggregateId: deletedProject,
          occurredAt: DateTime.formatIso(at(2)),
          commandId: null,
          causationEventId: null,
          correlationId: null,
          metadata: {},
          type: "project.deleted",
          payload: { projectId: deletedProject, deletedAt: DateTime.formatIso(at(2)) },
        }),
      );

      const both = ThreadId.make("thread:both");
      const assistantOnly = ThreadId.make("thread:assistant");
      const events: ReadonlyArray<OrchestrationV2DomainEvent> = [
        thread(both, project),
        message(both, "both-assistant", "assistant", "needle from the answer", { minute: 3 }),
        message(both, "both-user-old", "user", "older needle question", { minute: 1 }),
        message(both, "both-user-new", "user", "newer needle question", { minute: 2 }),
        thread(assistantOnly, project),
        message(assistantOnly, "assistant-only", "assistant", "needle in an answer"),
        message(assistantOnly, "assistant-streaming", "user", "needle still typing", {
          streaming: true,
        }),
        message(assistantOnly, "assistant-system", "system", "needle system prompt"),
        thread(ThreadId.make("thread:archived"), project, { archivedAt: at(1) }),
        message(ThreadId.make("thread:archived"), "archived", "user", "needle archived"),
        thread(ThreadId.make("thread:deleted"), project, { deletedAt: at(1) }),
        message(ThreadId.make("thread:deleted"), "deleted", "user", "needle deleted"),
        thread(ThreadId.make("thread:orphaned"), deletedProject),
        message(ThreadId.make("thread:orphaned"), "orphaned", "user", "needle orphaned"),
      ];
      yield* Effect.forEach(events, projections.apply, { discard: true });

      const result = yield* search.search({ query: "NEEDLE", limit: 20 });
      const byThread = [...result.matches].toSorted((a, b) => a.threadId.localeCompare(b.threadId));
      assert.deepEqual(
        byThread.map((match) => [match.threadId, match.source, match.snippet]),
        [
          [assistantOnly, "assistant", "needle in an answer"],
          [both, "user", "newer needle question"],
        ],
      );
      assert.deepEqual(
        byThread.map((match) => [match.matchCount, match.secondMatch]),
        [
          [1, undefined],
          [
            3,
            {
              source: "user",
              snippet: "older needle question",
              messageId: MessageId.make("both-user-old"),
            },
          ],
        ],
      );
      // Each snippet names its message, so a click can open the thread on it.
      assert.deepEqual(
        byThread.map((match) => match.messageId),
        [MessageId.make("assistant-only"), MessageId.make("both-user-new")],
      );
      assert.lengthOf((yield* search.search({ query: "needle", limit: 1 })).matches, 1);
      assert.deepEqual((yield* search.search({ query: "ne%le" })).matches, []);
    }),
  );

  it.effect("matches words in any order, quoted phrases and excluded terms", () =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const project = ProjectId.make("project:terms");
      yield* createProject(project);
      const a = ThreadId.make("thread:terms-a");
      const b = ThreadId.make("thread:terms-b");
      const c = ThreadId.make("thread:terms-c");
      yield* Effect.forEach(
        [
          thread(a, project),
          message(a, "terms-a", "user", "a zebra bug in the quokka login"),
          thread(b, project),
          message(b, "terms-b", "user", "the quokka login has no zebra problem"),
          thread(c, project),
          message(c, "terms-c", "user", "legacy zebra and quokka notes"),
        ],
        projections.apply,
        { discard: true },
      );
      const ids = (query: string) =>
        search
          .search({ query })
          .pipe(Effect.map((r) => r.matches.map((m) => m.threadId).toSorted()));
      assert.deepEqual(yield* ids("quokka zebra"), [a, b, c]);
      assert.deepEqual(yield* ids("quokka zebra -legacy"), [a, b]);
      assert.deepEqual(yield* ids('"quokka login"'), [a, b]);
      assert.deepEqual(yield* ids('"login quokka"'), []);
      assert.deepEqual(yield* ids("QUOK zeb"), [a, b, c]);
      // Quotes and FTS operators in the text are plain text, never syntax.
      assert.deepEqual(yield* ids('zebra OR "'), []);
      assert.deepEqual(yield* ids("-legacy"), []);
    }),
  );

  it.effect("checks terms too short for the index with a scan", () =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const project = ProjectId.make("project:short");
      yield* createProject(project);
      const hit = ThreadId.make("thread:short-hit");
      const miss = ThreadId.make("thread:short-miss");
      yield* Effect.forEach(
        [
          thread(hit, project),
          message(hit, "short-hit", "user", "go fetch the okapi"),
          thread(miss, project),
          message(miss, "short-miss", "user", "fetch the okapi now"),
        ],
        projections.apply,
        { discard: true },
      );
      const ids = (query: string) =>
        search.search({ query }).pipe(Effect.map((r) => r.matches.map((m) => m.threadId)));
      assert.deepEqual(yield* ids("go"), [hit]);
      assert.deepEqual(yield* ids("go okapi"), [hit]);
      assert.deepEqual(yield* ids("okapi -go"), [miss]);
    }),
  );

  it.effect("filters by project, date and archived threads", () =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const one = ProjectId.make("project:filter-one");
      const two = ProjectId.make("project:filter-two");
      yield* createProject(one);
      yield* createProject(two);
      const early = ThreadId.make("thread:filter-early");
      const late = ThreadId.make("thread:filter-late");
      const other = ThreadId.make("thread:filter-other");
      const archived = ThreadId.make("thread:filter-archived");
      yield* Effect.forEach(
        [
          thread(early, one),
          message(early, "filter-early", "user", "pangolin early", { minute: 5 }),
          thread(late, one),
          message(late, "filter-late", "user", "pangolin late", { minute: 30 }),
          thread(other, two),
          message(other, "filter-other", "user", "pangolin other", { minute: 30 }),
          thread(archived, one, { archivedAt: at(1) }),
          message(archived, "filter-archived", "user", "pangolin archived", { minute: 30 }),
        ],
        projections.apply,
        { discard: true },
      );
      const ids = (input: Omit<Parameters<typeof search.search>[0], "query">) =>
        search
          .search({ query: "pangolin", ...input })
          .pipe(Effect.map((r) => r.matches.map((m) => m.threadId).toSorted()));
      assert.deepEqual(yield* ids({}), [early, late, other]);
      assert.deepEqual(yield* ids({ projectIds: [two] }), [other]);
      assert.deepEqual(yield* ids({ projectIds: [] }), []);
      assert.deepEqual(yield* ids({ after: DateTime.formatIso(at(10)) }), [late, other]);
      assert.deepEqual(yield* ids({ before: DateTime.formatIso(at(10)) }), [early]);
      assert.deepEqual(yield* ids({ includeArchived: true }), [archived, early, late, other]);
    }),
  );

  it.effect("sorts newest or by relevance, counts every chat", () =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const project = ProjectId.make("project:sort");
      yield* createProject(project);
      const partialOld = ThreadId.make("thread:sort-partial-old");
      const whole = ThreadId.make("thread:sort-whole");
      const partialNew = ThreadId.make("thread:sort-partial-new");
      const many = ThreadId.make("thread:sort-many");
      yield* Effect.forEach(
        [
          thread(partialOld, project),
          message(partialOld, "sort-partial-old", "user", "marmosetset overview", { minute: 10 }),
          thread(whole, project),
          message(whole, "sort-whole", "user", "the marmoset.md list", { minute: 5 }),
          thread(partialNew, project),
          message(partialNew, "sort-partial-new", "user", "marmosets audit", { minute: 20 }),
          thread(many, project),
          message(many, "many-1", "user", "wombat one", { minute: 1 }),
          message(many, "many-2", "user", "wombat two", { minute: 2 }),
          message(many, "many-3", "user", "wombat three", { minute: 3 }),
        ],
        projections.apply,
        { discard: true },
      );
      const ids = (input: { readonly sort?: "newest" | "relevance"; readonly limit?: number }) =>
        search
          .search({ query: "marmoset", ...input })
          .pipe(Effect.map((result) => result.matches.map((match) => match.threadId)));

      // A whole word beats a partial hit even though it is the oldest message.
      assert.equal((yield* ids({ sort: "relevance" }))[0], whole);
      assert.deepEqual(yield* ids({ sort: "newest" }), [partialNew, partialOld, whole]);
      const page = yield* search.search({ query: "marmoset", sort: "newest", limit: 2 });
      assert.deepEqual([page.matches.length, page.totalCount], [2, 3]);
      const wombat = (yield* search.search({ query: "wombat", sort: "newest" })).matches[0];
      assert.deepEqual(
        [wombat?.snippet, wombat?.secondMatch?.snippet, wombat?.thirdMatch?.snippet],
        ["wombat three", "wombat two", "wombat one"],
      );
    }),
  );

  it.effect("keeps the index current as messages stream, finish and are removed", () =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const sql = yield* SqlClient.SqlClient;
      const project = ProjectId.make("project:sync");
      const threadId = ThreadId.make("thread:sync");
      yield* createProject(project);
      yield* projections.apply(thread(threadId, project));
      const count = () =>
        search.search({ query: "narwhal" }).pipe(Effect.map((r) => r.matches.length));
      yield* projections.apply(
        message(threadId, "sync-1", "assistant", "narwhal draft", { streaming: true }),
      );
      assert.equal(yield* count(), 0);
      yield* projections.apply(message(threadId, "sync-1", "assistant", "narwhal done"));
      assert.equal(yield* count(), 1);
      yield* projections.apply(message(threadId, "sync-1", "assistant", "unicorn done"));
      assert.equal(yield* count(), 0);
      yield* projections.apply(message(threadId, "sync-1", "assistant", "narwhal back"));
      assert.equal(yield* count(), 1);
      yield* sql`DELETE FROM orchestration_v2_projection_messages WHERE message_id = 'sync-1'`;
      assert.equal(yield* count(), 0);
    }),
  );

  it.effect("reports an unreadable match as a decode failure", () =>
    Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const sql = yield* SqlClient.SqlClient;
      const project = ProjectId.make("project:search-corrupt");
      const threadId = ThreadId.make("thread:corrupt");
      yield* createProject(project);
      yield* Effect.forEach(
        [thread(threadId, project), message(threadId, "corrupt", "user", "20260927")],
        projections.apply,
        { discard: true },
      );
      yield* sql`
        UPDATE orchestration_v2_projection_messages
        SET payload_json = json_set(payload_json, '$.text', 20260927)
        WHERE message_id = 'corrupt'
      `;

      const error = yield* Effect.flip(search.search({ query: "0260927" }));
      assert.equal(error.operation, "decode");
    }),
  );
});

it.effect("searches on the reader worker while the writer is busy", () =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-thread-search-" });
    const layerFile = Layer.mergeAll(
      ThreadSearch.layer,
      ProjectionStore.layer,
      ProjectStore.layer,
    ).pipe(
      Layer.provideMerge(SqlitePersistence.layerFromPath(path.join(directory, "state.sqlite"))),
      Layer.provide(NodeServices.layer),
    );

    yield* Effect.gen(function* () {
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const search = yield* ThreadSearch.ThreadSearch;
      const sql = yield* SqlClient.SqlClient;
      const project = ProjectId.make("project:search-reader");
      const threadId = ThreadId.make("thread:reader");
      yield* createProject(project);
      yield* Effect.forEach(
        [thread(threadId, project), message(threadId, "reader", "user", "needle on the reader")],
        projections.apply,
        { discard: true },
      );

      const writerHeld = yield* Deferred.make<void>();
      const releaseWriter = yield* Deferred.make<void>();
      const writer = yield* Effect.forkChild(
        sql.withTransaction(
          Deferred.succeed(writerHeld, undefined).pipe(
            Effect.andThen(Deferred.await(releaseWriter)),
          ),
        ),
      );
      yield* Deferred.await(writerHeld);
      const result = yield* search.search({ query: "needle" });
      yield* Deferred.succeed(releaseWriter, undefined);
      yield* Fiber.join(writer);

      assert.deepEqual(
        result.matches.map((match) => match.threadId),
        [threadId],
      );
    }).pipe(Effect.provide(layerFile));
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
