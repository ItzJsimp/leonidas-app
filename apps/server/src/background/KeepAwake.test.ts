import { describe, expect, it } from "@effect/vitest";
import type { ApplicationStoredEvent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import * as OrchestrationEventStore from "../persistence/OrchestrationEventStore.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";

import * as KeepAwake from "./KeepAwake.ts";

describe("KeepAwake", () => {
  it.effect("keeps one hold across a gap shorter than the grace and releases after it", () =>
    Effect.gen(function* () {
      const wanted = yield* Queue.unbounded<boolean>();
      const transitions = yield* Queue.unbounded<"held" | "released">();
      const hold = Effect.acquireRelease(Queue.offer(transitions, "held"), () =>
        Queue.offer(transitions, "released"),
      ).pipe(Effect.andThen(Effect.never), Effect.scoped);
      yield* KeepAwake.holdWhileWanted(Stream.fromQueue(wanted), hold, "60 seconds").pipe(
        Effect.forkScoped,
      );

      yield* Queue.offer(wanted, true);
      expect(yield* Queue.take(transitions)).toBe("held");

      yield* Queue.offer(wanted, false);
      yield* TestClock.adjust("30 seconds");
      yield* Queue.offer(wanted, true);
      yield* TestClock.adjust("120 seconds");
      expect(yield* Queue.size(transitions)).toBe(0);

      yield* Queue.offer(wanted, false);
      yield* TestClock.adjust("120 seconds");
      expect(yield* Queue.take(transitions)).toBe("released");
      expect(yield* Queue.size(transitions)).toBe(0);
    }),
  );

  it.effect(
    "sees runs and background work, and a waiting run or a command only as a tool in use",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const events = yield* Queue.unbounded<ApplicationStoredEvent>();
        const setRun = (status: string) =>
          sql`
          INSERT INTO orchestration_v2_projection_runs
            (run_id, thread_id, ordinal, provider, provider_thread_id, status, requested_at, payload_json)
          VALUES ('run', 'thread', 1, 'codex', 'provider-thread', ${status}, '2026-12-26', '{}')
          ON CONFLICT (run_id) DO UPDATE SET status = excluded.status
        `.pipe(Effect.andThen(Queue.offer(events, { event: { type: "run.updated" } } as never)));
        const setBackground = (pendingBackgroundTasks: ReadonlyArray<unknown>) =>
          Queue.offer(events, {
            event: {
              type: "provider-thread.updated",
              payload: { id: "provider-thread", pendingBackgroundTasks },
            },
          } as never);
        const store = Layer.mock(OrchestrationEventStore.OrchestrationEventStore)({
          latestApplicationSequence: Effect.succeed(0),
          streamApplicationEvents: () => Stream.fromQueue(events),
        });
        const watch = Effect.fn("test.watch")(function* (toolInUse: boolean) {
          const seen = yield* Queue.unbounded<boolean>();
          const work = yield* KeepAwake.activeWork({ toolInUse });
          yield* work.pipe(
            Stream.runForEach((busy) => Queue.offer(seen, busy)),
            Effect.forkScoped,
          );
          return Queue.take(seen);
        }, Effect.provide(store));

        const next = yield* watch(false);
        expect(yield* next).toBe(false);
        yield* setRun("running");
        expect(yield* next).toBe(true);
        yield* setBackground([
          { id: "task", kind: "subagent", description: "review", startedAt: "2026-12-26" },
        ]);
        expect(yield* next).toBe(true);
        yield* setRun("completed");
        expect(yield* next).toBe(true);
        yield* setBackground([]);
        expect(yield* next).toBe(false);
        yield* setRun("waiting");
        expect(yield* next).toBe(false);
        const inUse = yield* watch(true);
        expect(yield* inUse).toBe(true);
      }).pipe(Effect.provide(SqlitePersistence.layerMemory)),
  );

  it("ties each inhibitor to the server process", () => {
    for (const platform of ["win32", "darwin", "linux"] as const)
      expect(KeepAwake.inhibitorCommand(platform, 4242)?.args.join(" ")).toContain("4242");
    expect(KeepAwake.inhibitorCommand("aix", 4242)).toBeUndefined();
  });
});
