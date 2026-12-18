// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - Pre-commit check with Node built-ins only.
// Q3 term lint: fails when an added UI string holds an _Avoid_ term from CONTEXT.md "Agents & board".
// Common English words (active, step, lead...) are skipped: they would flag every screen.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";

const SECTION = "### Agents & board";
const SKIP_COMMON = new Set([
  "active",
  "enabled",
  "lead",
  "step",
  "owner",
  "job",
  "shift",
  "phase",
  "bot",
]);
const UI_FILE = /^apps\/web\/src\/.+\.tsx$/;
const TEST_FILE = /\.(?:test|spec)\./;

/** Avoid terms in the Agents & board section, with notes in parentheses removed. */
export function avoidTerms(context: string): string[] {
  const start = context.indexOf(SECTION);
  if (start < 0) return [];
  const rest = context.slice(start + SECTION.length);
  const end = rest.search(/^### /m);
  const body = end < 0 ? rest : rest.slice(0, end);
  const terms: string[] = [];
  for (const line of body.split("\n")) {
    const match = /^_Avoid_:\s*(.+)$/.exec(line);
    if (!match) continue;
    for (const raw of match[1]!.split(",")) {
      const term = raw
        .replace(/\([^)]*\)/g, "")
        .trim()
        .toLowerCase();
      if (term && !SKIP_COMMON.has(term)) terms.push(term);
    }
  }
  return terms;
}

/** UI text on one line: quoted strings and JSX text between tags. */
function uiText(line: string): string[] {
  const out = [...line.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]!);
  out.push(...[...line.matchAll(/>([^<>{}]+)</g)].map((m) => m[1]!));
  return out.filter((text) => /\s|^[A-Z]/.test(text));
}

export interface TermHit {
  readonly file: string;
  readonly line: number;
  readonly term: string;
}

export function findTermHits(diff: string, terms: ReadonlyArray<string>): TermHit[] {
  const hits: TermHit[] = [];
  let file = "";
  let line = 0;
  for (const text of diff.split("\n")) {
    const header = /^\+\+\+ b\/(.+)$/.exec(text);
    if (header) {
      file = header[1]!;
      continue;
    }
    const hunk = /^@@ -\S+ \+(\d+)/.exec(text);
    if (hunk) {
      line = Number(hunk[1]) - 1;
      continue;
    }
    if (!text.startsWith("+") || text.startsWith("+++")) continue;
    line += 1;
    if (!UI_FILE.test(file) || TEST_FILE.test(file)) continue;
    for (const ui of uiText(text.slice(1))) {
      for (const term of terms) {
        if (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(ui)) {
          hits.push({ file, line, term });
        }
      }
    }
  }
  return hits;
}

function main() {
  try {
    const terms = avoidTerms(NodeFS.readFileSync("CONTEXT.md", "utf8"));
    const diff = NodeChildProcess.execFileSync("git", ["diff", "--cached", "-U0", "--no-color"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    const hits = findTermHits(diff, terms);
    if (hits.length === 0) return;
    console.error("Commit blocked: UI text uses a term CONTEXT.md says to avoid");
    for (const hit of hits) console.error(`- ${hit.file}:${hit.line} "${hit.term}"`);
    console.error("Fix: use the glossary term (see CONTEXT.md, Agents & board).");
    process.exitCode = 1;
  } catch {
    // Fails open, like the other guards.
  }
}

if (process.argv[1] && import.meta.url === NodeURL.pathToFileURL(process.argv[1]).href) main();
