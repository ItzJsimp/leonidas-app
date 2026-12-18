// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - Standalone report script with Node built-ins only.
// Q5 decision coverage: lists Synthesis bullets in a grill log that no card gate covers.
// Usage: node scripts/check-decision-coverage.ts <grill-log.md> <cards-dir>
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

/** The bold label and text of each `- **Label:** text` bullet under "## Synthesis". */
export function synthesisBullets(log: string): { label: string; text: string }[] {
  const start = log.search(/^## Synthesis\b/m);
  if (start < 0) return [];
  const rest = log.slice(start + 1);
  const end = rest.search(/^## /m);
  const body = end < 0 ? rest : rest.slice(0, end);
  return [...body.matchAll(/^- \*\*([^*]+?):?\*\*:?\s*(.*)$/gm)].map((m) => ({
    label: m[1]!.trim(),
    text: m[2]!.trim(),
  }));
}

/** Done when lines of a card: the gates. */
export function gateText(card: string): string {
  const at = card.search(/^## Done when\b/m);
  if (at < 0) return "";
  const rest = card.slice(at + 1);
  const end = rest.search(/^## /m);
  return (end < 0 ? rest : rest.slice(0, end)).toLowerCase();
}

/** Bullets whose label no gate mentions. */
export function uncovered(
  bullets: ReadonlyArray<{ label: string }>,
  gates: ReadonlyArray<string>,
): string[] {
  return bullets
    .filter(({ label }) => !gates.some((gate) => gate.includes(label.toLowerCase())))
    .map(({ label }) => label);
}

function main() {
  const [log, dir] = process.argv.slice(2);
  if (!log || !dir) {
    console.error("Usage: node scripts/check-decision-coverage.ts <grill-log.md> <cards-dir>");
    process.exitCode = 2;
    return;
  }
  const gates = NodeFS.readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => gateText(NodeFS.readFileSync(NodePath.join(dir, name), "utf8")));
  const missing = uncovered(synthesisBullets(NodeFS.readFileSync(log, "utf8")), gates);
  if (missing.length === 0) {
    console.log("PASS: every Synthesis bullet has a card gate");
    return;
  }
  console.log(`UNCOVERED (${missing.length}):\n${missing.map((label) => `- ${label}`).join("\n")}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === NodeURL.pathToFileURL(process.argv[1]).href) main();
