import {
  EMPTY_TEACH_STATUS,
  mergeTeachStatus,
  sameTeachStatus,
  type TeachItem,
  type TeachStatus,
} from "@t3tools/contracts";
import { create } from "zustand";

import { useRepeatTipStore } from "./repeatTipStore";
import { tipKey } from "./repeatTip.logic";
import { useSpotlightStore } from "./spotlightStore";
import { useTourStore } from "./tourStore";

/**
 * The one durable record of what the user has seen. The three teach stores keep a fast copy in local
 * storage. The server file is the truth: it also lives in the AIOS folder and follows it.
 */
interface TeachStatusState {
  /** True once the record is loaded. The tour and the usage question wait for it. */
  readonly ready: boolean;
  readonly record: TeachStatus;
}

export const useTeachStatusStore = create<TeachStatusState>(() => ({
  ready: false,
  record: EMPTY_TEACH_STATUS,
}));

/** The record the stores show now. An item that did not change keeps its time. */
export function collectTeachStatus(previous: TeachStatus, now: string): TeachStatus {
  const items: Record<string, TeachItem> = {};
  const add = (id: string, state: TeachItem["state"]) => {
    const before = previous.items[id];
    items[id] = before?.state === state ? before : { state, at: now };
  };
  if (useTourStore.getState().status === "done") add("tour", "done");
  for (const [id, state] of Object.entries(useSpotlightStore.getState().features)) {
    add(`spotlight:${id}`, state);
  }
  const tips = useRepeatTipStore.getState();
  for (const question of tips.questions) {
    if (question.answered) add(`tip:${tipKey(question.words)}`, "answered");
  }
  for (const key of tips.answeredKeys) add(`tip:${key}`, "answered");
  return { version: 1, items };
}

/** Puts a record into the stores. A final state never goes back. */
export function applyTeachStatus(record: TeachStatus): void {
  if (record.items.tour?.state === "done" && useTourStore.getState().status !== "done") {
    useTourStore.setState({ status: "done" });
  }
  const features = { ...useSpotlightStore.getState().features };
  const keys = new Set(useRepeatTipStore.getState().answeredKeys);
  for (const [id, item] of Object.entries(record.items)) {
    if (id.startsWith("spotlight:") && (item.state === "later" || item.state === "tried")) {
      const feature = id.slice("spotlight:".length);
      if (features[feature] !== "tried") features[feature] = item.state;
    } else if (id.startsWith("tip:") && item.state === "answered") {
      keys.add(id.slice("tip:".length));
    }
  }
  useSpotlightStore.setState({ features });
  useRepeatTipStore.setState({ answeredKeys: [...keys] });
}

type Sync = (record: TeachStatus) => Promise<TeachStatus | null>;

/**
 * Loads the record, merges it with the stores, writes the merge back, and marks it ready. Then it
 * saves every later change. A failed call keeps the local copy and still marks it ready. Returns
 * the function that stops saving.
 */
export function startTeachStatusSync(sync: Sync, delayMs = 400): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let record = EMPTY_TEACH_STATUS;
  const now = () => new Date().toISOString();

  const save = async () => {
    const next = mergeTeachStatus(record, collectTeachStatus(record, now()));
    if (sameTeachStatus(next, record)) return;
    record = next;
    useTeachStatusStore.setState({ record });
    await sync(next);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void save(), delayMs);
  };

  void (async () => {
    const local = mergeTeachStatus(collectTeachStatus(EMPTY_TEACH_STATUS, now()));
    const merged = (await sync(local).catch(() => null)) ?? local;
    if (stopped) return;
    record = merged;
    applyTeachStatus(merged);
    useTeachStatusStore.setState({ ready: true, record });
  })();

  const unsubscribe = [
    useTourStore.subscribe(schedule),
    useSpotlightStore.subscribe(schedule),
    useRepeatTipStore.subscribe(schedule),
  ];
  return () => {
    stopped = true;
    clearTimeout(timer);
    for (const off of unsubscribe) off();
  };
}
