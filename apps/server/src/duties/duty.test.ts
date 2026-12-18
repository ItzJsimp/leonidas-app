import { describe, expect, it } from "vite-plus/test";

import {
  afterFailure,
  brakeHit,
  decideTick,
  parallelCap,
  trayBadge,
  type Brakes,
  type Conditions,
  type Duty,
  type DutyCard,
} from "./duty.ts";

const duty: Duty = {
  agentId: "builder",
  stage: "todo",
  autonomy: "stop-at-review",
  engine: "sub",
  onDuty: true,
  dailyNewCardCap: 5,
};
const card = (slug: string, over: Partial<DutyCard> = {}): DutyCard => ({
  slug,
  stage: "todo",
  assignee: null,
  status: "open",
  forceReview: false,
  attempts: 0,
  ...over,
});
const calm: Conditions = {
  quotaLeft: 0.9,
  dollarsToday: 0,
  paidEngine: false,
  hour: 12,
  cpuBusy: false,
  rateLimited: false,
};
const none: Brakes = { quotaReserve: null, dailyDollarCap: null, awayHours: null };
const tick = (over: Partial<Parameters<typeof decideTick>[0]> = {}) =>
  decideTick({
    duty,
    cards: [card("a")],
    runningNow: 0,
    brakes: none,
    conditions: calm,
    pausedAll: false,
    ...over,
  });

describe("parallelCap", () => {
  it("defaults to 6, clamps to 8, halves when busy", () => {
    expect(parallelCap(undefined, calm)).toBe(6);
    expect(parallelCap(20, calm)).toBe(8);
    expect(parallelCap(6, { cpuBusy: true, rateLimited: false })).toBe(3);
  });
});

describe("decideTick", () => {
  it("idles with no cards (zero model calls)", () => {
    expect(tick({ cards: [] })).toEqual({ kind: "idle", reason: "no-cards" });
    expect(tick({ cards: [card("a", { assignee: "other" })] })).toEqual({
      kind: "idle",
      reason: "no-cards",
    });
  });
  it("takes unassigned and own cards, up to the free room", () => {
    const cards = [card("a"), card("b", { assignee: "builder" }), card("c")];
    expect(tick({ cards, runningNow: 5 })).toEqual({ kind: "start", cards: ["a"] });
  });
  it("Q4: a run above the quota reserve line does not start", () => {
    const brakes = { ...none, quotaReserve: 0.2 };
    expect(tick({ brakes, conditions: { ...calm, quotaLeft: 0.2 } })).toEqual({
      kind: "idle",
      reason: "quota-reserve",
    });
    expect(tick({ brakes, conditions: { ...calm, quotaLeft: 0.5 } }).kind).toBe("start");
  });
  it("applies the dollar cap to paid engines only and the away hours window", () => {
    const cap = { ...none, dailyDollarCap: 3 };
    expect(brakeHit(cap, { ...calm, paidEngine: true, dollarsToday: 3 })).toBe("dollar-cap");
    expect(brakeHit(cap, { ...calm, paidEngine: false, dollarsToday: 9 })).toBeNull();
    const night = { ...none, awayHours: { from: 22, to: 6 } };
    expect(brakeHit(night, { ...calm, hour: 23 })).toBeNull();
    expect(brakeHit(night, { ...calm, hour: 12 })).toBe("away-hours");
  });
  it("L3: pause all wins", () => {
    expect(tick({ pausedAll: true })).toEqual({ kind: "idle", reason: "paused" });
  });
});

describe("afterFailure and trayBadge", () => {
  it("retries once, then blocks", () => {
    expect(afterFailure({ attempts: 0 }).kind).toBe("retry");
    expect(afterFailure({ attempts: 1 })).toEqual({ kind: "blocked", needsYou: true, toast: true });
  });
  it("counts running and blocked", () => {
    expect(trayBadge([{ status: "running" }, { status: "blocked" }, { status: "open" }])).toEqual({
      running: 1,
      blocked: 1,
    });
  });
});
