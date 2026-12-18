// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - Merge queue check with Node built-ins only.
// Q1 landing guard: an agent-authored commit lands only with a `Reviewer-Pass:` trailer, unless its
// card is Stop at review (`Autonomy: stop-at-review`), where a person reviews it.
import * as NodeURL from "node:url";
import { readCommits } from "./leonidas-release.ts";

export interface Commit {
  readonly subject: string;
  readonly body: string;
}

const has = (body: string, key: string, value?: RegExp) =>
  [...body.matchAll(new RegExp(`^${key}:\\s*(.+)$`, "gim"))].some(
    (m) => value === undefined || value.test(m[1]!.trim()),
  );

/** Subjects of agent-authored commits that may not land. Empty means the range passes. */
export function unreviewedAgentCommits(commits: ReadonlyArray<Commit>): string[] {
  return commits
    .filter(
      (commit) =>
        has(commit.body, "Agent-Authored") &&
        !has(commit.body, "Reviewer-Pass") &&
        !has(commit.body, "Autonomy", /^stop-at-review$/i),
    )
    .map((commit) => commit.subject);
}

function main() {
  const [range = "-1"] = process.argv.slice(2);
  const bad = unreviewedAgentCommits(readCommits(range));
  if (bad.length === 0) {
    console.log("PASS");
    return;
  }
  console.log(
    `FAIL: agent commits without a Reviewer pass\n${bad.map((s) => `- ${s}`).join("\n")}\n` +
      "Fix: a Reviewer agent adds a `Reviewer-Pass: <agent>` trailer, or the card is Stop at review (`Autonomy: stop-at-review`).",
  );
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === NodeURL.pathToFileURL(process.argv[1]).href) main();
