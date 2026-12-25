// @effect-diagnostics globalDate:off - the guard reads stored ISO times and gets its clock from the caller.
// @effect-diagnostics nodeBuiltinImport:off - the Duty state is one small JSON file.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import { keepDamagedCopy } from "../damagedFile.ts";
import { addLessons, notesFileOf, parseLessons, readNotes } from "./agentNotes.ts";
import { nextAutonomy, type Record_ } from "./autonomy.ts";
import { pickEngine, type Window } from "./arbitrage.ts";
import { afterFailure, type Brakes, type Conditions, type Duty, type DutyCard } from "./duty.ts";
import { runnerTick } from "./runner.ts";
import {
  canClose,
  findDuplicates,
  findLoops,
  overNewCardCap,
  type BoardCard,
  type GateResult,
} from "./steward.ts";

/** A card run in progress: the live card reads this, and a restart resumes polling from it. */
export interface ActiveRun {
  readonly slug: string;
  readonly agentId: string;
  readonly stage: string;
  readonly threadId: string;
  readonly engine: string;
  readonly startedAt: string;
  readonly steps: ReadonlyArray<string>;
}

export interface DutyState {
  readonly pausedAll: boolean;
  readonly userCap?: number;
  readonly brakes: Brakes;
  readonly duties: ReadonlyArray<Duty>;
  /** Per `agent:stage`: clean runs in a row and the earned autonomy level. */
  readonly records: Readonly<Record<string, Record_>>;
  readonly active: Readonly<Record<string, ActiveRun>>;
  /** Failed runs per card slug, cleared when the card settles. */
  readonly attempts: Readonly<Record<string, number>>;
  /** Who filed each card the agents made, for the daily new-card cap. */
  readonly created: Readonly<Record<string, { readonly by: string; readonly at: string }>>;
  /** What Duty runs on paid engines cost today, for the daily dollar cap. Resets on a new day. */
  readonly spent: { readonly day: string; readonly usd: number };
  /** The one-line reason each on-duty agent is idle (L1). */
  readonly idle: Readonly<Record<string, string>>;
}

/** Duties are off by default: no Duty is on until the user adds one. */
export const EMPTY_STATE: DutyState = {
  pausedAll: false,
  brakes: { quotaReserve: null, dailyDollarCap: null, awayHours: null },
  duties: [],
  records: {},
  active: {},
  attempts: {},
  created: {},
  spent: { day: "", usd: 0 },
  idle: {},
};

const dayOf = (date: Date) => date.toLocaleDateString("en-CA");

/** Where one install keeps its Duty state. */
export const dutyStateFile = (stateDir: string) => NodePath.join(stateDir, "duties.json");

/** A damaged file reads as paused: the lost limits could be the ones that stop a paid run. */
export function readDutyState(file: string): DutyState {
  if (!NodeFS.existsSync(file)) return EMPTY_STATE;
  try {
    return { ...EMPTY_STATE, ...(JSON.parse(NodeFS.readFileSync(file, "utf8")) as DutyState) };
  } catch {
    keepDamagedCopy(file);
    return { ...EMPTY_STATE, pausedAll: true };
  }
}

export function writeDutyState(file: string, state: DutyState): void {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  // A rename is one step, so a crash cannot leave half a file.
  NodeFS.writeFileSync(`${file}.tmp`, `${JSON.stringify(state, null, 2)}\n`);
  NodeFS.renameSync(`${file}.tmp`, file);
}

/** A board card with the fields the loop needs. */
export interface LoopCard extends BoardCard {
  readonly stage: string;
  readonly assignee: string | null;
  readonly forceReview: boolean;
}

export type SettleTo = "review" | "done" | "blocked";

export type PollResult =
  | { readonly state: "running"; readonly steps: ReadonlyArray<string> }
  | { readonly state: "succeeded" }
  | { readonly state: "failed"; readonly error: string };

/** Everything the loop touches outside this file, so a test needs no server and no model. */
export interface DutyPorts {
  readonly now: () => Date;
  /** Disabled state with the reason, such as no AIOS folder. */
  readonly enabled: Effect.Effect<
    { readonly ok: true } | { readonly ok: false; readonly reason: string }
  >;
  readonly stateFile: string;
  readonly heartbeatFile: string;
  readonly cards: Effect.Effect<ReadonlyArray<LoopCard>>;
  /** What the brakes read for this engine. Null means no engine is usable now. */
  readonly conditions: (engine: string | null) => Effect.Effect<Conditions>;
  readonly windows: Effect.Effect<ReadonlyArray<Window>>;
  /** Starts one engine run on a card. `error` is the failed run's error, for the retry. */
  readonly start: (input: {
    readonly duty: Duty;
    readonly card: LoopCard;
    readonly engine: string;
    readonly lessons: ReadonlyArray<string>;
    readonly error?: string;
  }) => Effect.Effect<{ readonly threadId: string }>;
  /** The last reply of a finished run, or "" when it wrote none. */
  readonly reply: (run: ActiveRun) => Effect.Effect<string>;
  readonly poll: (run: ActiveRun) => Effect.Effect<PollResult>;
  /** Dollars a finished run cost on a paid engine, or 0 on a plan or local engine. */
  readonly cost: (run: ActiveRun) => Effect.Effect<number>;
  /** Reruns the card's gates. A gate the runner cannot rerun counts as not passed. */
  readonly gates: (card: LoopCard) => Effect.Effect<ReadonlyArray<GateResult>>;
  readonly settle: (card: LoopCard, to: SettleTo, note: string) => Effect.Effect<void>;
  /** Needs you plus a toast, for a blocked card. */
  readonly alertBlocked: (card: LoopCard, error: string) => Effect.Effect<void>;
}

const levelOf = (state: DutyState, duty: Duty) =>
  state.records[`${duty.agentId}:${duty.stage}`]?.level ?? duty.autonomy;

/** One wake of the Duty loop: settle finished runs, then pick up waiting cards. */
export const dutyTick = Effect.fn("dutyTick")(function* (ports: DutyPorts) {
  let state = readDutyState(ports.stateFile);
  // Duties are off by default: with no Duty and no run in flight, nothing else is read.
  if (state.duties.length === 0 && Object.keys(state.active).length === 0) {
    return { kind: "ran", started: 0, settled: 0 } as const;
  }
  const gate = yield* ports.enabled;
  if (!gate.ok) return { kind: "disabled", reason: gate.reason } as const;
  const save = (next: DutyState) => {
    state = next;
    writeDutyState(ports.stateFile, state);
  };
  const notesFile = notesFileOf(ports.stateFile);
  const cards = yield* ports.cards;
  const dutyOf = (agentId: string, stage: string) =>
    state.duties.find((duty) => duty.agentId === agentId && duty.stage === stage);
  let started = 0;
  let settled = 0;
  // The board snapshot is older than this tick's moves, so a card settled here is not picked again.
  const touched = new Set<string>();

  const begin = Effect.fn("dutyTick.begin")(function* (
    duty: Duty,
    card: LoopCard,
    engine: string,
    error?: string,
  ) {
    const { threadId } = yield* ports.start({
      duty,
      card,
      engine,
      lessons: readNotes(notesFile)[duty.agentId] ?? [],
      ...(error === undefined ? {} : { error }),
    });
    save({
      ...state,
      active: {
        ...state.active,
        [card.slug]: {
          slug: card.slug,
          agentId: duty.agentId,
          stage: duty.stage,
          threadId,
          engine,
          startedAt: ports.now().toISOString(),
          steps: [],
        },
      },
    });
    started += 1;
  });

  // 1. Settle the runs that ended.
  for (const run of Object.values(state.active)) {
    const polled = yield* ports.poll(run);
    if (polled.state === "running") {
      save({ ...state, active: { ...state.active, [run.slug]: { ...run, steps: polled.steps } } });
      continue;
    }
    const { [run.slug]: _gone, ...active } = state.active;
    touched.add(run.slug);
    // A run's own spend counts toward the daily cap, whether it passed or failed.
    const today = dayOf(ports.now());
    const before = state.spent.day === today ? state.spent.usd : 0;
    state = { ...state, spent: { day: today, usd: before + (yield* ports.cost(run)) } };
    const card = cards.find((item) => item.slug === run.slug);
    const duty = dutyOf(run.agentId, run.stage);
    save({ ...state, active });
    // Before a retry starts, so the retry already reads them.
    addLessons(notesFile, run.agentId, parseLessons(yield* ports.reply(run)));
    if (card === undefined || duty === undefined) continue;
    const key = `${run.agentId}:${run.stage}`;
    if (polled.state === "failed") {
      const failed = state.attempts[run.slug] ?? 0;
      save({ ...state, attempts: { ...state.attempts, [run.slug]: failed + 1 } });
      if (afterFailure({ attempts: failed }).kind === "retry") {
        yield* begin(duty, card, run.engine, polled.error);
      } else {
        yield* ports.settle(card, "blocked", polled.error);
        yield* ports.alertBlocked(card, polled.error);
        settled += 1;
      }
      continue;
    }
    // F5: the claim never closes the card; the rerun gates do, and only at Full finish.
    const passed = canClose(yield* ports.gates(card));
    const record = state.records[key] ?? { cleanRuns: 0, level: duty.autonomy };
    const { [run.slug]: _attempts, ...attempts } = state.attempts;
    save({
      ...state,
      attempts,
      records: passed ? { ...state.records, [key]: nextAutonomy(record, "clean") } : state.records,
    });
    const close = passed && !card.forceReview && record.level === "full-finish";
    yield* ports.settle(
      card,
      close ? "done" : "review",
      passed ? "Gates pass on rerun." : "Gates did not pass on rerun; a person checks it.",
    );
    settled += 1;
  }

  // 2. Pick up waiting cards. runnerTick writes the heartbeat and costs no model call when idle.
  const windows = yield* ports.windows;
  for (const duty of state.duties) {
    const engine = duty.engine === "auto" ? pickEngine(windows, ports.now()) : duty.engine;
    const read = yield* ports.conditions(engine);
    const own = state.spent.day === dayOf(ports.now()) ? state.spent.usd : 0;
    const conditions = { ...read, dollarsToday: read.dollarsToday + own };
    const dutyCards: DutyCard[] = cards.map((card) => ({
      slug: card.slug,
      stage: card.stage,
      assignee: card.assignee,
      status:
        state.active[card.slug] !== undefined || touched.has(card.slug)
          ? "running"
          : card.status === "blocked"
            ? "blocked"
            : card.status === "done"
              ? "done"
              : "open",
      forceReview: card.forceReview,
      attempts: state.attempts[card.slug] ?? 0,
    }));
    const picked: string[] = [];
    let idle = "";
    runnerTick({
      readInput: () => ({
        duty: { ...duty, autonomy: levelOf(state, duty) },
        cards: dutyCards,
        runningNow: Object.keys(state.active).length,
        ...(state.userCap === undefined ? {} : { userCap: state.userCap }),
        brakes: state.brakes,
        conditions,
        pausedAll: state.pausedAll,
      }),
      start: (slugs) => picked.push(...slugs),
      now: ports.now,
      heartbeatFile: ports.heartbeatFile,
      onIdle: (decision) => {
        idle = decision.kind === "idle" ? decision.reason : "";
      },
    });
    if (state.idle[duty.agentId] !== idle) {
      save({ ...state, idle: { ...state.idle, [duty.agentId]: idle } });
    }
    if (engine === null) continue;
    for (const slug of picked) {
      const card = cards.find((item) => item.slug === slug);
      if (card !== undefined) yield* begin(duty, card, engine);
    }
  }
  return { kind: "ran", started, settled } as const;
});

/** Why an agent may not file this card now, or null. Duplicates and loops flag; the cap refuses. */
function cardFileCheck(input: {
  readonly state: DutyState;
  readonly cards: ReadonlyArray<BoardCard>;
  readonly agentId: string;
  readonly title: string;
  readonly parent: string | null;
  readonly now: Date;
}): { readonly refuse: string | null; readonly flags: ReadonlyArray<string> } {
  const day = input.now.toISOString().slice(0, 10);
  const duty = input.state.duties.find((item) => item.agentId === input.agentId);
  // The new card counts as one more creation today when the cap is checked.
  const draft: BoardCard = {
    slug: "(new)",
    title: input.title,
    createdBy: input.agentId,
    createdAt: input.now.toISOString(),
    parent: input.parent,
    status: "open",
    runStartedAt: null,
  };
  const all = [...input.cards, draft];
  const caps = duty === undefined ? {} : { [input.agentId]: duty.dailyNewCardCap };
  const refuse = overNewCardCap(all, caps, day).includes(input.agentId)
    ? `${input.agentId} reached its daily limit of new cards.`
    : null;
  const flags = [
    ...findDuplicates(all)
      .filter((group) => group.includes("(new)"))
      .map(() => "A card with the same title is open."),
    ...(findLoops(all).includes("(new)") ? ["The parent chain is too deep or loops."] : []),
  ];
  return { refuse, flags };
}

/** The Duty agent that runs this thread, or null for any other chat. */
const agentOfThread = (state: DutyState, threadId: string | undefined) =>
  Object.values(state.active).find((run) => run.threadId === threadId)?.agentId ?? null;

/**
 * The create guard for a card an agent files in a Duty run. Other chats pass untouched. It reads
 * the saved Duty state, so the check holds across a restart.
 */
export function guardNewCard(
  stateDir: string,
  tasks: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly status: string;
    readonly createdAt: number;
    readonly parent?: string | undefined;
  }>,
  threadId: string | undefined,
  card: { readonly title: string; readonly parent?: string | undefined },
  now: Date,
): { readonly refuse: string | null; readonly flags: ReadonlyArray<string> } {
  const state = readDutyState(dutyStateFile(stateDir));
  const agentId = agentOfThread(state, threadId);
  if (agentId === null) return { refuse: null, flags: [] };
  const cards: BoardCard[] = tasks.map((task) => ({
    slug: task.id,
    title: task.title,
    createdBy: state.created[task.id]?.by ?? null,
    createdAt: new Date(task.createdAt).toISOString(),
    parent: task.parent ?? null,
    status: task.status,
    runStartedAt: null,
  }));
  return cardFileCheck({
    state,
    cards,
    agentId,
    title: card.title,
    parent: card.parent ?? null,
    now,
  });
}

/** Remembers who filed a card, so the next guard counts it against that agent's daily cap. */
export function noteCreatedCard(
  stateDir: string,
  threadId: string | undefined,
  slug: string,
  now: Date,
): void {
  const stateFile = dutyStateFile(stateDir);
  const state = readDutyState(stateFile);
  const agentId = agentOfThread(state, threadId);
  if (agentId === null) return;
  writeDutyState(stateFile, {
    ...state,
    // Only today's cards count against the cap, so older entries are dropped and the map stays small.
    created: {
      ...Object.fromEntries(
        Object.entries(state.created).filter(([, made]) =>
          made.at.startsWith(now.toISOString().slice(0, 10)),
        ),
      ),
      [slug]: { by: agentId, at: now.toISOString() },
    },
  });
}
