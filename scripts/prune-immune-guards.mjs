// Drops immune guards that nothing triggered in 60 days. The check file stays; only its register entry goes.
import { readFileSync, writeFileSync } from "node:fs";

const TTL_MS = 60 * 24 * 60 * 60 * 1000;
export function pruneGuards(guards, now = Date.now()) {
  return guards.filter(
    (guard) => now - Date.parse(guard.last_triggered ?? guard.created_at) < TTL_MS,
  );
}

if (
  import.meta.url === `file://${process.argv[1].replaceAll("\\", "/")}` ||
  process.argv[1]?.endsWith("prune-immune-guards.mjs")
) {
  const file = new URL("./immune-guards.json", import.meta.url);
  const kept = pruneGuards(JSON.parse(readFileSync(file, "utf8")));
  writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`);
}
