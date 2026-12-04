// Dev-only "Demo data / Worst case" toggle. Importing this module swaps three store atoms
// (thread shells, providers, quota report) for wrappers that return a fixture when the toggle
// is not on Demo. The swap happens where real data enters, so components stay untouched.
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { rovingGroup } from "../lib/rovingGroup";

import { environmentPresentations } from "../state/presentation";
import { serverEnvironment } from "../state/server";
import { environmentThreadShells } from "../state/threads";
import {
  WORST_CASE_MODES,
  type WorstCaseMode,
  worstProviders,
  worstQuotaReport,
  worstThreads,
} from "./worstCaseFixtures";

const PARAM = "data";
const STORAGE_KEY = "leonidas:dev:worst-case";

function initialMode(): WorstCaseMode {
  const fromUrl = new URLSearchParams(window.location.search).get(PARAM);
  // The router can drop unknown search params on navigation, so storage keeps it across reloads.
  const value = fromUrl ?? window.localStorage.getItem(STORAGE_KEY);
  return WORST_CASE_MODES.includes(value as WorstCaseMode) ? (value as WorstCaseMode) : "demo";
}

const modeAtom = Atom.keepAlive(
  Atom.make<WorstCaseMode>(import.meta.env.DEV ? initialMode() : "demo"),
);

if (import.meta.env.DEV) {
  type Mutable<T> = { -readonly [K in keyof T]: T[K] };
  const threads = environmentThreadShells as Mutable<typeof environmentThreadShells>;
  const realThreads = threads.threadShellsAtom;
  threads.threadShellsAtom = Atom.make((get) => worstThreads(get(modeAtom), get(realThreads)));

  const presentations = environmentPresentations as Mutable<typeof environmentPresentations>;
  const realProviders = presentations.providersByEnvironmentAtom;
  presentations.providersByEnvironmentAtom = Atom.make((get) =>
    worstProviders(get(modeAtom), get(realProviders)),
  );

  const server = serverEnvironment as Mutable<typeof serverEnvironment>;
  const realQuota = server.chatQuotaReport;
  // One atom per argument set, so a component gets the same atom on every render.
  const quotaAtoms = new Map<string, ReturnType<typeof realQuota>>();
  server.chatQuotaReport = ((args: { environmentId: EnvironmentId; input: { days: number } }) => {
    const key = `${args.environmentId}:${args.input.days}`;
    let atom = quotaAtoms.get(key);
    if (!atom) {
      const real = realQuota(args);
      atom = Atom.make((get) => {
        const mode = get(modeAtom);
        return mode === "demo" ? get(real) : AsyncResult.success(worstQuotaReport(mode));
      }) as unknown as ReturnType<typeof realQuota>;
      quotaAtoms.set(key, atom);
    }
    return atom;
  }) as typeof realQuota;
}

const LABELS: Record<WorstCaseMode, string> = {
  demo: "Demo data",
  worst: "Worst case",
  empty: "Empty",
  one: "One",
  huge: "1,000 rows",
};

// Three surfaces mount the toggle. Only the first mounted one renders; the next takes over on unmount.
const owners: Array<object> = [];
const listeners = new Set<() => void>();

export function WorstCaseToggle() {
  const [me] = useState(() => ({}));
  const [, rerender] = useState(0);
  useEffect(() => {
    const notify = () => rerender((count) => count + 1);
    owners.push(me);
    listeners.add(notify);
    listeners.forEach((listener) => listener());
    return () => {
      owners.splice(owners.indexOf(me), 1);
      listeners.delete(notify);
      listeners.forEach((listener) => listener());
    };
  }, [me]);
  const mode = useAtomValue(modeAtom);
  const setMode = useAtomSet(modeAtom);
  if (!import.meta.env.DEV || owners[0] !== me) return null;

  const select = (next: WorstCaseMode) => {
    setMode(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    const url = new URL(window.location.href);
    url.searchParams.set(PARAM, next);
    window.history.replaceState(window.history.state, "", url);
  };

  return createPortal(
    <div
      ref={rovingGroup}
      role="radiogroup"
      aria-label="Dev data"
      style={{
        position: "fixed",
        bottom: 12,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 2147483647,
        display: "flex",
        gap: 2,
        padding: 3,
        borderRadius: 999,
        background: "#d4d4d8",
        font: "12px system-ui, sans-serif",
      }}
    >
      {WORST_CASE_MODES.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={mode === option}
          onClick={() => select(option)}
          style={{
            border: 0,
            borderRadius: 999,
            padding: "4px 10px",
            cursor: "pointer",
            color: "#18181b",
            background: mode === option ? "#ffffff" : "transparent",
          }}
        >
          {LABELS[option]}
        </button>
      ))}
    </div>,
    document.body,
  );
}
