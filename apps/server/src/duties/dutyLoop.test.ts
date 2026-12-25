// @effect-diagnostics globalDate:off - fixed dates make the tests repeatable.
// @effect-diagnostics nodeBuiltinImport:off - the loop keeps its state in a temp file.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import { it } from "@effect/vitest";
import { describe, expect } from "vite-plus/test";

import {
  dutyTick,
  EMPTY_STATE,
  guardNewCard,
  readDutyState,
  writeDutyState,
  type DutyPorts,
  type DutyState,
  type LoopCard,
  type PollResult,
  type SettleTo,
} from "./dutyLoop.ts";
import type { Duty } from "./duty.ts";

const now = new Date("2026-12-18T12:00:00Z");
const duty: Duty = {
  agentId: "builder",
  stage: "todo",
  autonomy: "full-finish",
  engine: "fake/model",
  onDuty: true,
  dailyNewCardCap: 2,
};
const card = (slug: string, extra: Partial<LoopCard> = {}): LoopCard => ({
  slug,
  title: slug,
  createdBy: null,
  createdAt: now.toISOString(),
  parent: null,
  status: "todo",
  runStartedAt: null,
  stage: "todo",
  assignee: null,
  forceReview: false,
  ...extra,
});

describe("damaged Duty state", () => {
  const stateFile = () =>
    NodePath.join(
      NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "duty-damaged-")),
      "duties.json",
    );

  it("reads as paused and keeps a copy of the damaged file", () => {
    const file = stateFile();
    NodeFS.writeFileSync(file, '{"pausedAll":true,"brakes":{"daily');
    expect(readDutyState(file).pausedAll).toBe(true);
    writeDutyState(file, EMPTY_STATE);
    expect(NodeFS.readFileSync(`${file}.damaged`, "utf8")).toBe(
      '{"pausedAll":true,"brakes":{"daily',
    );
  });

  it("starts unpaused, with no copy, when there is no file yet", () => {
    const file = stateFile();
    expect(readDutyState(file)).toEqual(EMPTY_STATE);
    expect(NodeFS.existsSync(`${file}.damaged`)).toBe(false);
  });
});

function setup(state: Partial<DutyState>, cards: LoopCard[]) {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "duty-loop-"));
  const stateFile = NodePath.join(dir, "duties.json");
  writeDutyState(stateFile, { ...EMPTY_STATE, ...state });
  const calls = {
    starts: [] as Array<{ slug: string; error?: string }>,
    settled: [] as Array<{ slug: string; to: SettleTo }>,
    alerts: [] as string[],
    lessons: [] as Array<ReadonlyArray<string>>,
  };
  const script = {
    poll: { state: "running", steps: [] } as PollResult,
    gates: true,
    cost: 0,
    reply: "",
  };
  const ports: DutyPorts = {
    now: () => now,
    enabled: Effect.succeed({ ok: true as const }),
    stateFile,
    heartbeatFile: NodePath.join(dir, "hb.txt"),
    cards: Effect.succeed(cards),
    conditions: () =>
      Effect.succeed({
        quotaLeft: 1,
        dollarsToday: 0,
        paidEngine: false,
        hour: 12,
        cpuBusy: false,
        rateLimited: false,
      }),
    windows: Effect.succeed([]),
    // A fake engine: no model call, no network.
    start: ({ card: c, error, lessons }) =>
      Effect.sync(() => {
        calls.lessons.push(lessons);
        calls.starts.push({ slug: c.slug, ...(error === undefined ? {} : { error }) });
        return { threadId: `thread-${c.slug}` };
      }),
    poll: () => Effect.sync(() => script.poll),
    reply: () => Effect.sync(() => script.reply),
    cost: () => Effect.sync(() => script.cost),
    gates: () => Effect.sync(() => [{ gate: "g", passed: script.gates }]),
    settle: (c, to) => Effect.sync(() => void calls.settled.push({ slug: c.slug, to })),
    alertBlocked: (c) => Effect.sync(() => void calls.alerts.push(c.slug)),
  };
  return { ports, calls, script, stateFile };
}

const run = dutyTick;

describe("dutyTick", () => {
  it.effect("starts a waiting card, and starts nothing when none waits", () =>
    Effect.gen(function* () {
      const busy = setup({ duties: [duty] }, [card("a")]);
      yield* run(busy.ports);
      expect(busy.calls.starts.map((s) => s.slug)).toEqual(["a"]);
      const idle = setup({ duties: [duty] }, [card("a", { stage: "review" })]);
      yield* run(idle.ports);
      expect(idle.calls.starts).toEqual([]);
      expect(readDutyState(idle.stateFile).idle["builder"]).toBe("no-cards");
    }),
  );

  it.effect("starts nothing while paused, and records the paused reason", () =>
    Effect.gen(function* () {
      const t = setup({ duties: [duty], pausedAll: true }, [card("a")]);
      yield* run(t.ports);
      expect(t.calls.starts).toEqual([]);
      expect(readDutyState(t.stateFile).idle["builder"]).toBe("paused");
    }),
  );

  it.effect(
    "starts nothing and reads no board with no Duty, because Duties are off by default",
    () =>
      Effect.gen(function* () {
        const off = setup({}, [card("a")]);
        let reads = 0;
        yield* run({ ...off.ports, cards: Effect.sync(() => ((reads += 1), [card("a")])) });
        expect(off.calls.starts).toEqual([]);
        expect(reads).toBe(0);
      }),
  );

  it.effect("shows a disabled state with the reason when there is no AIOS", () =>
    Effect.gen(function* () {
      const t = setup({ duties: [duty] }, [card("a")]);
      const out = yield* run({
        ...t.ports,
        enabled: Effect.succeed({ ok: false as const, reason: "No AIOS folder." }),
      });
      expect(out).toEqual({ kind: "disabled", reason: "No AIOS folder." });
      expect(t.calls.starts).toEqual([]);
    }),
  );

  it.effect("retries a failed run once with its error, then blocks the card and alerts", () =>
    Effect.gen(function* () {
      const t = setup({ duties: [duty] }, [card("a")]);
      yield* run(t.ports);
      t.script.poll = { state: "failed", error: "boom" };
      yield* run(t.ports);
      expect(t.calls.starts).toEqual([{ slug: "a" }, { slug: "a", error: "boom" }]);
      expect(t.calls.settled).toEqual([]);
      yield* run(t.ports);
      expect(t.calls.settled).toEqual([{ slug: "a", to: "blocked" }]);
      expect(t.calls.alerts).toEqual(["a"]);
      expect(t.calls.starts).toHaveLength(2);
    }),
  );

  it.effect("writes a run's lessons and hands them to the next run", () =>
    Effect.gen(function* () {
      const t = setup({ duties: [duty] }, [card("a")]);
      yield* run(t.ports);
      t.script.poll = { state: "failed", error: "boom" };
      t.script.reply = "Lesson: install before tests";
      yield* run(t.ports);
      expect(t.calls.lessons).toEqual([[], ["install before tests"]]);
    }),
  );

  it.effect("leaves a claimed card open when its gates fail on rerun", () =>
    Effect.gen(function* () {
      const t = setup(
        { duties: [duty], records: { "builder:todo": { cleanRuns: 9, level: "full-finish" } } },
        [card("a")],
      );
      yield* run(t.ports);
      t.script.poll = { state: "succeeded" };
      t.script.gates = false;
      yield* run(t.ports);
      expect(t.calls.settled).toEqual([{ slug: "a", to: "review" }]);
    }),
  );

  it.effect("closes only at Full finish with passing gates, and stops at review otherwise", () =>
    Effect.gen(function* () {
      const full = setup(
        { duties: [duty], records: { "builder:todo": { cleanRuns: 5, level: "full-finish" } } },
        [card("a")],
      );
      yield* run(full.ports);
      full.script.poll = { state: "succeeded" };
      yield* run(full.ports);
      expect(full.calls.settled).toEqual([{ slug: "a", to: "done" }]);

      const forced = setup(
        { duties: [duty], records: { "builder:todo": { cleanRuns: 5, level: "full-finish" } } },
        [card("a", { forceReview: true })],
      );
      yield* run(forced.ports);
      forced.script.poll = { state: "succeeded" };
      yield* run(forced.ports);
      expect(forced.calls.settled).toEqual([{ slug: "a", to: "review" }]);
    }),
  );

  it.effect("promotes the agent to Full finish after 5 clean runs, from stored records", () =>
    Effect.gen(function* () {
      const stop: Duty = { ...duty, autonomy: "stop-at-review" };
      const t = setup(
        { duties: [stop], records: { "builder:todo": { cleanRuns: 4, level: "stop-at-review" } } },
        [card("a")],
      );
      yield* run(t.ports);
      t.script.poll = { state: "succeeded" };
      yield* run(t.ports);
      expect(readDutyState(t.stateFile).records["builder:todo"]).toEqual({
        cleanRuns: 5,
        level: "full-finish",
      });
    }),
  );

  it.effect("starts no run at or below the quota reserve line, and says why", () =>
    Effect.gen(function* () {
      const brakes = { quotaReserve: 0.2, dailyDollarCap: null, awayHours: null };
      const low = setup({ duties: [duty], brakes }, [card("a")]);
      yield* run({
        ...low.ports,
        conditions: (engine) =>
          low.ports.conditions(engine).pipe(Effect.map((c) => ({ ...c, quotaLeft: 0.2 }))),
      });
      expect(low.calls.starts).toEqual([]);
      expect(readDutyState(low.stateFile).idle["builder"]).toBe("quota-reserve");
      const ok = setup({ duties: [duty], brakes }, [card("a")]);
      yield* run({
        ...ok.ports,
        conditions: (engine) =>
          ok.ports.conditions(engine).pipe(Effect.map((c) => ({ ...c, quotaLeft: 0.21 }))),
      });
      expect(ok.calls.starts.map((s) => s.slug)).toEqual(["a"]);
    }),
  );

  it.effect("starts no paid run at the daily dollar cap, but a free run still starts", () =>
    Effect.gen(function* () {
      const brakes = { quotaReserve: null, dailyDollarCap: 5, awayHours: null };
      const over = (paidEngine: boolean) => {
        const t = setup({ duties: [duty], brakes }, [card("a")]);
        return {
          t,
          ports: {
            ...t.ports,
            conditions: (engine: string | null) =>
              t.ports
                .conditions(engine)
                .pipe(Effect.map((c) => ({ ...c, dollarsToday: 5, paidEngine }))),
          },
        };
      };
      const paid = over(true);
      yield* run(paid.ports);
      expect(paid.t.calls.starts).toEqual([]);
      expect(readDutyState(paid.t.stateFile).idle["builder"]).toBe("dollar-cap");
      const free = over(false);
      yield* run(free.ports);
      expect(free.t.calls.starts.map((s) => s.slug)).toEqual(["a"]);
    }),
  );

  it.effect("counts a Duty run's own spend, so the run that reaches the cap stops the next", () =>
    Effect.gen(function* () {
      const brakes = { quotaReserve: null, dailyDollarCap: 5, awayHours: null };
      const t = setup({ duties: [duty], brakes }, [card("a")]);
      const paid = {
        ...t.ports,
        conditions: (engine: string | null) =>
          t.ports.conditions(engine).pipe(Effect.map((c) => ({ ...c, paidEngine: true }))),
      };
      yield* run(paid);
      expect(t.calls.starts.map((s) => s.slug)).toEqual(["a"]);
      // Run a ends and cost $5, so card b waits.
      t.script.poll = { state: "succeeded" };
      t.script.cost = 5;
      yield* run({ ...paid, cards: Effect.succeed([card("a", { status: "done" }), card("b")]) });
      expect(t.calls.starts.map((s) => s.slug)).toEqual(["a"]);
      expect(readDutyState(t.stateFile).idle["builder"]).toBe("dollar-cap");
      expect(readDutyState(t.stateFile).spent.usd).toBe(5);
    }),
  );

  it.effect("picks the subscription window near reset when the engine is auto", () =>
    Effect.gen(function* () {
      const t = setup({ duties: [{ ...duty, engine: "auto" }] }, [card("a")]);
      const engines: string[] = [];
      yield* run({
        ...t.ports,
        windows: Effect.succeed([
          { engine: "late", subscription: true, unused: 0.5, resetsAt: "2026-12-20T00:00:00Z" },
          { engine: "soon", subscription: true, unused: 0.2, resetsAt: "2026-12-18T14:00:00Z" },
          { engine: "paid", subscription: false, unused: 1, resetsAt: "2026-12-18T12:30:00Z" },
        ]),
        start: (input) => Effect.sync(() => (engines.push(input.engine), { threadId: "t" })),
      });
      expect(engines).toEqual(["soon"]);
    }),
  );
});

describe("guardNewCard", () => {
  const filed = (id: string, title: string, parent?: string) => ({
    id,
    title,
    status: "todo",
    createdAt: now.getTime(),
    ...(parent === undefined ? {} : { parent }),
  });
  // One Duty run on thread "t1" for agent "builder", cap 2 a day.
  const withRun = (created: DutyState["created"] = {}) => {
    const t = setup(
      {
        duties: [duty],
        created,
        active: {
          x: {
            slug: "x",
            agentId: "builder",
            stage: "todo",
            threadId: "t1",
            engine: "e",
            startedAt: "",
            steps: [],
          },
        },
      },
      [],
    );
    return t.stateFile;
  };
  const dir = (file: string) => NodePath.dirname(file);
  const mine = { by: "builder", at: now.toISOString() };

  it("refuses a new card over the daily cap, for the Duty run only", () => {
    const file = withRun({ a: mine, b: mine });
    const tasks = [filed("a", "one"), filed("b", "two")];
    expect(guardNewCard(dir(file), tasks, "t1", { title: "three" }, now).refuse).toContain(
      "daily limit",
    );
    expect(guardNewCard(dir(file), tasks, "other", { title: "three" }, now).refuse).toBeNull();
    expect(
      guardNewCard(dir(file), tasks.slice(0, 1), "t1", { title: "two" }, now).refuse,
    ).toBeNull();
  });

  it("flags a duplicate title and a deep parent chain", () => {
    const file = withRun();
    const dup = guardNewCard(
      dir(file),
      [filed("a", "Fix the thing")],
      "t1",
      { title: "fix the thing!" },
      now,
    );
    expect(dup.flags).toEqual(["A card with the same title is open."]);
    const chain = ["a", "b", "c", "d", "e"].map((id, i, all) => filed(id, id, all[i + 1]));
    const deep = guardNewCard(dir(file), chain, "t1", { title: "new", parent: "a" }, now);
    expect(deep.flags).toEqual(["The parent chain is too deep or loops."]);
  });
});
