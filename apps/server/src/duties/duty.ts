/** Pure rules for Duties (ADR 0002). No I/O: the runner feeds these facts and acts on the answer. */

export type AutonomyLevel = "stop-at-review" | "full-finish";

export interface Duty {
  readonly agentId: string;
  /** The board Stage this Duty owns, such as "todo", "review" or "land". */
  readonly stage: string;
  readonly autonomy: AutonomyLevel;
  /** Engine id, for example a subscription provider or a local model. */
  readonly engine: string;
  readonly onDuty: boolean;
  /** Most new cards this agent may create per day. */
  readonly dailyNewCardCap: number;
}

export interface DutyCard {
  readonly slug: string;
  readonly stage: string;
  readonly assignee: string | null;
  readonly status: "open" | "running" | "blocked" | "done";
  /** True when the card forces Stop at review. */
  readonly forceReview: boolean;
  readonly attempts: number;
}

export interface Brakes {
  /** Fraction of quota to keep free for the user's own chats, 0 to 1. Null means off. */
  readonly quotaReserve: number | null;
  /** Daily dollar cap for paid models. Null means off. */
  readonly dailyDollarCap: number | null;
  /** Hours (0 to 23, local) when Duties may run. Null means any time. */
  readonly awayHours: { readonly from: number; readonly to: number } | null;
}

export interface Conditions {
  /** Fraction of the engine's quota still unused, 0 to 1. */
  readonly quotaLeft: number;
  readonly dollarsToday: number;
  readonly paidEngine: boolean;
  readonly hour: number;
  readonly cpuBusy: boolean;
  readonly rateLimited: boolean;
}

export const DEFAULT_PARALLEL = 6;
export const MAX_PARALLEL = 8;

/** The user's cap, clamped to 1..8. The cap shrinks by half on a rate limit or busy CPU. */
export function parallelCap(
  userCap: number | undefined,
  c: Pick<Conditions, "cpuBusy" | "rateLimited">,
) {
  const cap = Math.min(MAX_PARALLEL, Math.max(1, Math.floor(userCap ?? DEFAULT_PARALLEL)));
  return c.cpuBusy || c.rateLimited ? Math.max(1, Math.floor(cap / 2)) : cap;
}

export type Brake = "quota-reserve" | "dollar-cap" | "away-hours";

/** The first brake that stops a new run, or null. */
export function brakeHit(brakes: Brakes, c: Conditions): Brake | null {
  if (brakes.quotaReserve !== null && c.quotaLeft <= brakes.quotaReserve) return "quota-reserve";
  if (brakes.dailyDollarCap !== null && c.paidEngine && c.dollarsToday >= brakes.dailyDollarCap) {
    return "dollar-cap";
  }
  const away = brakes.awayHours;
  if (away !== null) {
    const inside =
      away.from <= away.to
        ? c.hour >= away.from && c.hour < away.to
        : c.hour >= away.from || c.hour < away.to;
    if (!inside) return "away-hours";
  }
  return null;
}

/** A card this Duty takes: in its Stage, open, and either assigned to it or unassigned. */
export function takesCard(duty: Duty, card: DutyCard): boolean {
  return (
    duty.onDuty &&
    card.status === "open" &&
    card.stage === duty.stage &&
    (card.assignee === null || card.assignee === duty.agentId)
  );
}

export type IdleReason = "paused" | "quota-reserve" | "dollar-cap" | "away-hours" | "no-cards";

export type TickDecision =
  | { readonly kind: "idle"; readonly reason: IdleReason }
  | { readonly kind: "start"; readonly cards: ReadonlyArray<string> };

export interface TickInput {
  readonly duty: Duty;
  readonly cards: ReadonlyArray<DutyCard>;
  readonly runningNow: number;
  readonly userCap?: number;
  readonly brakes: Brakes;
  readonly conditions: Conditions;
  readonly pausedAll: boolean;
}

/**
 * One wake. Costs no model call: with no waiting card it returns idle before any engine is touched,
 * and a brake hit also returns idle. The idle reason feeds the one-line status (L1).
 */
export function decideTick(input: TickInput): TickDecision {
  if (input.pausedAll) return { kind: "idle", reason: "paused" };
  const waiting = input.cards.filter((card) => takesCard(input.duty, card));
  if (waiting.length === 0) return { kind: "idle", reason: "no-cards" };
  const hit = brakeHit(input.brakes, input.conditions);
  if (hit !== null) return { kind: "idle", reason: hit };
  const room = parallelCap(input.userCap, input.conditions) - input.runningNow;
  if (room <= 0) return { kind: "idle", reason: "no-cards" };
  return { kind: "start", cards: waiting.slice(0, room).map((card) => card.slug) };
}

export const IDLE_TEXT: Record<IdleReason, string> = {
  paused: "Paused",
  "quota-reserve": "Waiting: quota reserve line reached",
  "dollar-cap": "Waiting: daily dollar cap reached",
  "away-hours": "Waiting: outside your away hours",
  "no-cards": "No cards waiting",
};

export type RunOutcome =
  | { readonly kind: "retry" }
  | { readonly kind: "blocked"; readonly needsYou: true; readonly toast: true };

/** A failed run retries once with its error in context, then the card is Blocked, in Needs you, with a toast. */
export function afterFailure(card: Pick<DutyCard, "attempts">): RunOutcome {
  return card.attempts < 1 ? { kind: "retry" } : { kind: "blocked", needsYou: true, toast: true };
}

/** Stop at review, unless the agent is Full finish and the card does not force review. */
export function landsWithoutReview(
  duty: Pick<Duty, "autonomy">,
  card: Pick<DutyCard, "forceReview">,
) {
  return duty.autonomy === "full-finish" && !card.forceReview;
}

/** L2: the tray badge counts. */
export function trayBadge(cards: ReadonlyArray<Pick<DutyCard, "status">>) {
  return {
    running: cards.filter((card) => card.status === "running").length,
    blocked: cards.filter((card) => card.status === "blocked").length,
  };
}
