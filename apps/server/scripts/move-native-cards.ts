#!/usr/bin/env node

// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - a plain command-line script.
/**
 * Moves the app's native task cards into the AIOS `tasks/` folder. Dry run by default: it lists
 * what would move and writes nothing. Pass `--apply` to move.
 *
 *   node scripts/move-native-cards.ts --native <state>/task-board --aios <aios> [--map from=to] [--apply]
 */
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import {
  applyNativeMove,
  planNativeMove,
  type NativeMoveOptions,
} from "../src/taskBoard/nativeCardMove.ts";

const { values } = NodeUtil.parseArgs({
  options: {
    native: { type: "string" },
    aios: { type: "string" },
    map: { type: "string", multiple: true },
    apply: { type: "boolean", default: false },
  },
});

const nativeRoot =
  values.native ??
  NodePath.join(
    process.env.T3CODE_HOME ?? NodePath.join(NodeOS.homedir(), ".t3"),
    "userdata",
    "task-board",
  );
const aiosRoot = values.aios ?? process.env.AIOS_ROOT;
if (!aiosRoot) {
  console.error("Pass --aios <folder> or set AIOS_ROOT.");
  process.exit(1);
}

const slugMap: Record<string, string> = {};
for (const pair of values.map ?? []) {
  const [from, to] = pair.split("=");
  if (!from || !to) {
    console.error(`Bad --map "${pair}". Use from=to.`);
    process.exit(1);
  }
  slugMap[from.toLowerCase()] = to.toLowerCase();
}

const options: NativeMoveOptions = { nativeRoot, aiosRoot, slugMap };
const plan = planNativeMove(options);

const bySlug = new Map<string, number>();
for (const item of plan.moves) bySlug.set(item.toSlug, (bySlug.get(item.toSlug) ?? 0) + 1);
console.log(`Native board: ${nativeRoot}`);
console.log(`AIOS: ${aiosRoot}`);
console.log(`Would move ${plan.moves.length} cards:`);
for (const [slug, count] of [...bySlug].toSorted((a, b) => b[1] - a[1])) {
  console.log(`  ${slug}: ${count}`);
}
const skippedBy = new Map<string, number>();
for (const item of plan.skipped) {
  const key = item.slug ? `${item.reason} (${item.slug})` : item.reason;
  skippedBy.set(key, (skippedBy.get(key) ?? 0) + 1);
}
console.log(`Skipped ${plan.skipped.length} cards:`);
for (const [key, count] of [...skippedBy].toSorted((a, b) => b[1] - a[1])) {
  console.log(`  ${key}: ${count}`);
}

if (!values.apply) {
  console.log("Dry run. Nothing was written. Pass --apply to move these cards.");
} else {
  const { moved } = applyNativeMove(options, plan);
  console.log(`Moved ${moved} cards.`);
}
