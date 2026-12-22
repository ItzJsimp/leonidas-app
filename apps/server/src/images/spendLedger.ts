// @effect-diagnostics nodeBuiltinImport:off preferSchemaOverJson:off globalDate:off globalDateInEffect:off - Plain file helper and local calendar days for the spend file.
/**
 * Spend ledger for paid image sources. It adds up cost per local calendar day and checks the
 * day, week (from Monday) and month caps before a paid run. Spend and caps live in one small file.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { IMAGES_DEFAULT_MONTHLY_CAP_USD, type ImagesCloudState } from "@t3tools/contracts";

import { keepDamagedCopy } from "../damagedFile.ts";

export interface SpendCaps {
  readonly dayUsd: number | null;
  readonly weekUsd: number | null;
  readonly monthUsd: number | null;
}

interface Saved {
  days: Record<string, number>;
  caps: SpendCaps;
}

const DAYS_KEPT = 62;
const DEFAULT_CAPS: SpendCaps = {
  dayUsd: null,
  weekUsd: null,
  monthUsd: IMAGES_DEFAULT_MONTHLY_CAP_USD,
};

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** The Monday of the week that holds `d`. */
const mondayOf = (d: Date) => {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
};
const usd = (value: number) => `$${value.toFixed(2)}`;

/** A damaged file blocks paid images, because the lost limits and spend are not known. */
const BLOCKED_CAPS: SpendCaps = { dayUsd: 0, weekUsd: 0, monthUsd: 0 };

const readSaved = (file: string): Saved => {
  if (!NodeFS.existsSync(file)) return { days: {}, caps: DEFAULT_CAPS };
  try {
    const raw = JSON.parse(NodeFS.readFileSync(file, "utf8")) as Partial<Saved>;
    const cap = (value: unknown, fallback: number | null) =>
      value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0)
        ? (value as number | null)
        : fallback;
    const days: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw.days ?? {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof value === "number" && value >= 0)
        days[key] = value;
    }
    return {
      days,
      caps: {
        dayUsd: cap(raw.caps?.dayUsd, DEFAULT_CAPS.dayUsd),
        weekUsd: cap(raw.caps?.weekUsd, DEFAULT_CAPS.weekUsd),
        monthUsd: cap(raw.caps?.monthUsd, DEFAULT_CAPS.monthUsd),
      },
    };
  } catch {
    keepDamagedCopy(file);
    return { days: {}, caps: BLOCKED_CAPS };
  }
};

export interface SpendLedger {
  readonly caps: () => SpendCaps;
  readonly setCaps: (patch: Partial<SpendCaps>) => void;
  /** Adds the real cost of one finished paid image. */
  readonly record: (costUsd: number) => void;
  /** A plain message when `estimateUsd` would pass a cap. Null when the run may go. */
  readonly check: (estimateUsd: number) => string | null;
  readonly state: (connected: boolean) => ImagesCloudState;
}

export function createSpendLedger(options: { file: string; now?: () => Date }): SpendLedger {
  const now = options.now ?? (() => new Date());
  const saved = readSaved(options.file);

  const sums = () => {
    const today = now();
    const todayKey = dayKey(today);
    const mondayKey = dayKey(mondayOf(today));
    const monthPrefix = todayKey.slice(0, 8);
    let day = 0;
    let week = 0;
    let month = 0;
    for (const [key, value] of Object.entries(saved.days)) {
      if (key === todayKey) day += value;
      if (key >= mondayKey && key <= todayKey) week += value;
      if (key.startsWith(monthPrefix) && key <= todayKey) month += value;
    }
    return { day, week, month };
  };

  const persist = () => {
    try {
      NodeFS.mkdirSync(NodePath.dirname(options.file), { recursive: true });
      NodeFS.writeFileSync(`${options.file}.tmp`, JSON.stringify(saved));
      NodeFS.renameSync(`${options.file}.tmp`, options.file);
    } catch {
      // shortcut: a failed save keeps the spend in memory only, upgrade when the state folder can be read-only.
    }
  };

  return {
    caps: () => saved.caps,
    setCaps: (patch) => {
      saved.caps = { ...saved.caps, ...patch };
      persist();
    },
    record: (costUsd) => {
      if (!(costUsd > 0)) return;
      const key = dayKey(now());
      saved.days[key] = (saved.days[key] ?? 0) + costUsd;
      const oldest = dayKey(new Date(now().getTime() - DAYS_KEPT * 86_400_000));
      for (const old of Object.keys(saved.days)) if (old < oldest) delete saved.days[old];
      persist();
    },
    check: (estimateUsd) => {
      const spent = sums();
      const rows = [
        ["daily", "today", spent.day, saved.caps.dayUsd],
        ["weekly", "this week", spent.week, saved.caps.weekUsd],
        ["monthly", "this month", spent.month, saved.caps.monthUsd],
      ] as const;
      for (const [name, when, total, cap] of rows) {
        if (cap !== null && total + estimateUsd > cap + 1e-9) {
          return `The ${name} limit of ${usd(cap)} stops this image. You spent ${usd(total)} ${when}. Raise the limit in Images settings.`;
        }
      }
      return null;
    },
    state: (connected) => {
      const spent = sums();
      return {
        openrouterConnected: connected,
        day: { spentUsd: spent.day, capUsd: saved.caps.dayUsd },
        week: { spentUsd: spent.week, capUsd: saved.caps.weekUsd },
        month: { spentUsd: spent.month, capUsd: saved.caps.monthUsd },
      };
    },
  };
}
