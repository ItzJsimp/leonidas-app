// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalDateInEffect:off - Test drives plain code against a temp folder and fixed dates.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { createSpendLedger } from "./spendLedger.ts";

const tempFile = () =>
  NodePath.join(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "spend-")), "spend.json");

// Wednesday 2026-12-16, local time.
const wed = new Date(2026, 11, 16, 12, 0, 0);
const daysAgo = (n: number) => new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() - n, 12);

describe("spend ledger", () => {
  it("starts with a $5 monthly cap and no day or week cap", () => {
    const ledger = createSpendLedger({ file: tempFile(), now: () => wed });
    expect(ledger.caps()).toEqual({ dayUsd: null, weekUsd: null, monthUsd: 5 });
    expect(ledger.check(4.99)).toBeNull();
    expect(ledger.check(5.01)).toContain("monthly limit of $5.00");
  });

  it("stops a paid run that would pass the daily cap", () => {
    const ledger = createSpendLedger({ file: tempFile(), now: () => wed });
    ledger.setCaps({ dayUsd: 0.1, monthUsd: null });
    ledger.record(0.08);
    expect(ledger.check(0.02)).toBeNull();
    expect(ledger.check(0.03)).toContain("daily limit of $0.10");
    expect(ledger.check(0.03)).toContain("You spent $0.08 today");
  });

  it("counts the week from Monday and the month from the 1st", () => {
    const file = tempFile();
    const at = { now: wed };
    const ledger = createSpendLedger({ file, now: () => at.now });
    ledger.setCaps({ dayUsd: null, weekUsd: 1, monthUsd: 3 });
    at.now = daysAgo(2); // Monday 14th
    ledger.record(0.9);
    at.now = daysAgo(3); // Sunday 13th: last week, same month
    ledger.record(2);
    at.now = wed;
    expect(ledger.state(false).week.spentUsd).toBeCloseTo(0.9);
    expect(ledger.state(false).month.spentUsd).toBeCloseTo(2.9);
    expect(ledger.check(0.2)).toContain("weekly limit");
    expect(ledger.check(0.05)).toBeNull();
    ledger.setCaps({ weekUsd: null });
    expect(ledger.check(0.2)).toContain("monthly limit");
  });

  it("blocks paid images after a damaged file until the user sets the limits", () => {
    const file = tempFile();
    NodeFS.writeFileSync(file, "{broken");
    const ledger = createSpendLedger({ file, now: () => wed });
    expect(ledger.check(0.01)).toContain("limit of $0.00");
    expect(ledger.check(0)).toBeNull();
    ledger.setCaps({ dayUsd: null, weekUsd: null, monthUsd: 5 });
    expect(ledger.check(0.01)).toBeNull();
    expect(NodeFS.readFileSync(`${file}.damaged`, "utf8")).toBe("{broken");
  });

  it("keeps spend and caps after a restart", () => {
    const file = tempFile();
    const first = createSpendLedger({ file, now: () => wed });
    first.setCaps({ dayUsd: 2, monthUsd: 9 });
    first.record(0.5);
    const second = createSpendLedger({ file, now: () => wed });
    expect(second.caps()).toEqual({ dayUsd: 2, weekUsd: null, monthUsd: 9 });
    expect(second.state(true)).toMatchObject({
      openrouterConnected: true,
      day: { spentUsd: 0.5, capUsd: 2 },
    });
  });

  it("a free image never trips a cap that is already reached", () => {
    const ledger = createSpendLedger({ file: tempFile(), now: () => wed });
    ledger.setCaps({ monthUsd: 1 });
    ledger.record(1);
    expect(ledger.check(0)).toBeNull();
    expect(ledger.check(0.01)).not.toBeNull();
  });
});
