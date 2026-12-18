import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

// What the teaching system remembers: tour done, spotlight seen, tip "Not now". Only ids, states and
// times: never message text. The server keeps one copy in its data folder and one in the AIOS folder.

export const TeachItemState = Schema.Literals(["later", "tried", "done", "answered"]);
export type TeachItemState = typeof TeachItemState.Type;

export const TeachItem = Schema.Struct({
  state: TeachItemState,
  /** ISO time of the last change. */
  at: Schema.String,
});
export type TeachItem = typeof TeachItem.Type;

export const TeachStatus = Schema.Struct({
  version: Schema.Literal(1),
  items: Schema.Record(Schema.String, TeachItem),
});
export type TeachStatus = typeof TeachStatus.Type;

export const TeachStatusSyncInput = Schema.Struct({
  record: TeachStatus,
  /** The connected AIOS folder, or null. A leading `~` is the user folder. */
  aiosFolder: Schema.NullOr(TrimmedNonEmptyString.check(Schema.isMaxLength(1024))),
});
export type TeachStatusSyncInput = typeof TeachStatusSyncInput.Type;

export const EMPTY_TEACH_STATUS: TeachStatus = { version: 1, items: {} };

const MAX_ITEMS = 500;
const STATES: readonly string[] = ["later", "tried", "done", "answered"];

/** "later" is the only state that is not final. */
const rank = (state: TeachItemState): number => (state === "later" ? 1 : 2);

/** Reads any parsed JSON as a record. A broken or old file gives an empty record, never an error. */
export function parseTeachStatus(value: unknown): TeachStatus {
  if (typeof value !== "object" || value === null) return EMPTY_TEACH_STATUS;
  const record = value as { version?: unknown; items?: unknown };
  if (record.version !== 1 || typeof record.items !== "object" || record.items === null) {
    return EMPTY_TEACH_STATUS;
  }
  const items: Record<string, TeachItem> = {};
  for (const [id, raw] of Object.entries(record.items).slice(0, MAX_ITEMS)) {
    const item = raw as { state?: unknown; at?: unknown } | null;
    if (
      id.length > 0 &&
      id.length <= 120 &&
      typeof item?.state === "string" &&
      STATES.includes(item.state) &&
      typeof item.at === "string" &&
      Number.isFinite(Date.parse(item.at))
    ) {
      items[id] = { state: item.state as TeachItemState, at: item.at };
    }
  }
  return { version: 1, items };
}

/**
 * Per item, the later time wins. An item that is final ("tried", "done", "answered") never goes
 * back to "later", whatever the times say.
 */
export function mergeTeachStatus(...records: readonly TeachStatus[]): TeachStatus {
  const items: Record<string, TeachItem> = {};
  for (const record of records) {
    for (const [id, item] of Object.entries(record.items)) {
      const current = items[id];
      if (
        !current ||
        rank(item.state) > rank(current.state) ||
        (rank(item.state) === rank(current.state) && Date.parse(item.at) > Date.parse(current.at))
      ) {
        items[id] = item;
      }
    }
  }
  return { version: 1, items };
}

export function sameTeachStatus(a: TeachStatus, b: TeachStatus): boolean {
  const left = Object.entries(a.items);
  return (
    left.length === Object.keys(b.items).length &&
    left.every(([id, item]) => b.items[id]?.state === item.state && b.items[id]?.at === item.at)
  );
}
