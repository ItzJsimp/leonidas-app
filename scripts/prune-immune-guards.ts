// @effect-diagnostics nodeBuiltinImport:off globalDate:off - Small CLI script that edits one JSON file with Node built-ins.
// Drops immune guards that nothing triggered in 60 days. The check file stays; only its register entry goes.
import * as NodeFS from "node:fs";

const TTL_MS = 60 * 24 * 60 * 60 * 1000;
interface Guard {
  readonly created_at: string;
  readonly last_triggered?: string | null;
}

export function pruneGuards<T extends Guard>(guards: readonly T[], now = Date.now()): T[] {
  return guards.filter(
    (guard) => now - Date.parse(guard.last_triggered ?? guard.created_at) < TTL_MS,
  );
}

if (process.argv[1]?.endsWith("prune-immune-guards.ts")) {
  const file = new URL("./immune-guards.json", import.meta.url);
  const kept = pruneGuards(JSON.parse(NodeFS.readFileSync(file, "utf8")));
  NodeFS.writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`);
}
