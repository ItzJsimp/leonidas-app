// @effect-diagnostics globalDate:off - fixed dates make the tests repeatable.
import { describe, expect, it } from "vite-plus/test";

import { pickEngine } from "./arbitrage.ts";
import { nextAutonomy } from "./autonomy.ts";
import { heartbeatTaskScript, isStale } from "./heartbeat.ts";
import { guardDrafts } from "./lessons.ts";
import {
  canClose,
  findDuplicates,
  findLoops,
  findStuckRuns,
  overNewCardCap,
  type BoardCard,
} from "./steward.ts";

const c = (slug: string, over: Partial<BoardCard> = {}): BoardCard => ({
  slug,
  title: slug,
  createdBy: null,
  createdAt: "2026-12-18T01:00:00Z",
  parent: null,
  status: "open",
  runStartedAt: null,
  ...over,
});

describe("steward", () => {
  it("finds duplicate titles, ignoring case and punctuation and done cards", () => {
    const cards = [
      c("a", { title: "Fix the bug!" }),
      c("b", { title: "fix the  bug" }),
      c("d", { title: "Fix the bug", status: "done" }),
    ];
    expect(findDuplicates(cards)).toEqual([["a", "b"]]);
  });
  it("finds loops and deep chains", () => {
    const cards = [c("x", { parent: "y" }), c("y", { parent: "x" }), c("z")];
    expect(findLoops(cards).sort()).toEqual(["x", "y"]);
    const deep = ["a", "b", "c", "d", "e", "f"].map((s, i, all) =>
      c(s, { parent: all[i + 1] ?? null }),
    );
    expect(findLoops(deep)).toContain("a");
  });
  it("finds stuck runs", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    const cards = [
      c("old", { status: "running", runStartedAt: "2026-12-18T10:00:00Z" }),
      c("new", { status: "running", runStartedAt: "2026-12-18T11:50:00Z" }),
    ];
    expect(findStuckRuns(cards, now)).toEqual(["old"]);
  });
  it("flags agents over the daily new-card cap", () => {
    const cards = [1, 2, 3].map((n) => c(`n${n}`, { createdBy: "bot" }));
    expect(overNewCardCap(cards, { bot: 2 }, "2026-12-18")).toEqual(["bot"]);
    expect(overNewCardCap(cards, { bot: 3 }, "2026-12-18")).toEqual([]);
  });
  it("F5: only passing reruns close a card; a claim alone never does", () => {
    expect(canClose([])).toBe(false);
    expect(
      canClose([
        { gate: "t", passed: true },
        { gate: "l", passed: false },
      ]),
    ).toBe(false);
    expect(canClose([{ gate: "t", passed: true }])).toBe(true);
  });
});

describe("heartbeat", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  it("Q2: stale after 15 minutes or when missing", () => {
    expect(isStale(null, now)).toBe(true);
    expect(isStale("2026-12-18T11:40:00Z", now)).toBe(true);
    expect(isStale("2026-12-18T11:50:00Z", now)).toBe(false);
    expect(isStale("garbage", now)).toBe(true);
  });
  it("escapes quotes in the task script path", () => {
    expect(heartbeatTaskScript("C:/it's/hb.txt")).toContain("C:/it''s/hb.txt");
  });
});

describe("earned autonomy (F1)", () => {
  it("promotes after 5 clean runs and demotes on a revert or send-back", () => {
    let rec = { cleanRuns: 0, level: "stop-at-review" as const } as ReturnType<typeof nextAutonomy>;
    for (let i = 0; i < 4; i++) rec = nextAutonomy(rec, "clean");
    expect(rec.level).toBe("stop-at-review");
    rec = nextAutonomy(rec, "clean");
    expect(rec.level).toBe("full-finish");
    expect(nextAutonomy(rec, "revert")).toEqual({ cleanRuns: 0, level: "stop-at-review" });
    expect(nextAutonomy(rec, "send-back").level).toBe("stop-at-review");
  });
});

describe("quota arbitrage (F2)", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const w = [
    { engine: "paid", subscription: false, unused: 1, resetsAt: "2026-12-18T12:30:00Z" },
    { engine: "subLate", subscription: true, unused: 0.9, resetsAt: "2026-12-20T00:00:00Z" },
    { engine: "subSoon", subscription: true, unused: 0.3, resetsAt: "2026-12-18T15:00:00Z" },
    { engine: "subEmpty", subscription: true, unused: 0, resetsAt: "2026-12-18T12:10:00Z" },
  ];
  it("prefers the subscription window nearest reset with quota left", () => {
    expect(pickEngine(w, now)).toBe("subSoon");
    expect(
      pickEngine(
        w.filter((x) => !x.subscription),
        now,
      ),
    ).toBe("paid");
    expect(pickEngine([], now)).toBeNull();
  });
});

describe("lessons to guards (F3)", () => {
  it("drafts a guard card after two rejects of one class", () => {
    const rejects = [
      { cardSlug: "a", failureClass: "missing test" },
      { cardSlug: "b", failureClass: "missing test" },
      { cardSlug: "c", failureClass: "bad name" },
    ];
    expect(guardDrafts(rejects)).toEqual([
      { title: "Add a guard for: missing test", failureClass: "missing test" },
    ]);
  });
});
