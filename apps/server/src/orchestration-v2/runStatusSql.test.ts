// @effect-diagnostics nodeBuiltinImport:off - Reads the SQL text of the source files.
import * as NodeFS from "node:fs";

import {
  isRunEnded,
  isRunOpen,
  isRunReplying,
  isRunStarted,
  OrchestrationV2RunStatus,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

const keyOf = (statuses: ReadonlyArray<string>) => statuses.toSorted().join(" ");

const RULES = new Set(
  [
    isRunOpen,
    isRunStarted,
    isRunReplying,
    isRunEnded,
    // A rollback reads the ended runs that an earlier rollback did not take.
    (status: OrchestrationV2RunStatus) => isRunEnded(status) && status !== "rolled_back",
  ].map((rule) => keyOf(OrchestrationV2RunStatus.literals.filter((status) => rule(status)))),
);

/** The statuses that only a run has. */
const RUN_ONLY = /'(?:preparing|queued)'/;

/** The table behind `alias.status`, or behind a bare `status`: the nearest one before it. */
function tableAt(before: string, alias: string | undefined) {
  // Text in closed parentheses belongs to another subquery.
  let sql = before.slice(-6_000);
  for (let last = ""; last !== sql;) {
    last = sql;
    sql = sql.replace(/\([^()]*\)/g, "");
  }
  const tables = [
    ...sql.matchAll(/\borchestration_v2_(?:projection_)?(\w+)(?:\s+(?:AS\s+)?(\w+))?/g),
  ];
  return tables.findLast((table) => alias === undefined || table[2] === alias)?.[1];
}

/** Each `status IN (...)` list that filters runs. */
function runStatusLists(path: string) {
  const source = NodeFS.readFileSync(new URL(path, import.meta.url), "utf8");
  return [...source.matchAll(/(?:\b(\w+)\.)?\bstatus IN \(('[^)]*')\)/g)].flatMap((match) => {
    const [, alias, list = ""] = match;
    if (!RUN_ONLY.test(list) && tableAt(source.slice(0, match.index), alias) !== "runs") return [];
    return [
      {
        line: source.slice(0, match.index).split("\n").length,
        statuses: keyOf([...list.matchAll(/'(\w+)'/g)].map((status) => status[1] ?? "")),
      },
    ];
  });
}

// SQLite picks a partial index only when the query repeats the index's own text, so these lists
// stay written out in the SQL. This test keeps them equal to the rules in contracts.
describe("run status lists in SQL", () => {
  it.each([
    ["./ProjectionStore.ts", 20],
    ["../background/KeepAwake.ts", 1],
    ["../persistence/Migrations/OrchestrationV2/RecoveryIndexes.ts", 1],
  ])("%s uses only the shared rules", (path, atLeast) => {
    const lists = runStatusLists(path);
    // A list that this test no longer finds would pass unseen.
    expect(lists.length).toBeGreaterThanOrEqual(atLeast);
    expect(lists.filter((list) => !RULES.has(list.statuses))).toEqual([]);
  });
});
