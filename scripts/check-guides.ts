// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - Release checks run before dependency installation, with Node built-ins only.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const RAIL_FILE = "apps/web/src/components/twoState/railItems.ts";
const GUIDES_FILE = "apps/web/src/teach/guides.ts";
const MIN_QUESTIONS = 3;

interface GuideLike {
  readonly id?: unknown;
  readonly line?: unknown;
  readonly about?: unknown;
  readonly moves?: unknown;
  readonly questions?: unknown;
  readonly introducedIn?: unknown;
  readonly news?: unknown;
}

export interface GuideCheck {
  ok: boolean;
  reasons: string[];
}

/** The tab ids in the rail source: every `item("group", "id", ...)` call. */
export function tabIds(railSource: string): string[] {
  return [...railSource.matchAll(/\bitem\(\s*"[a-z-]+",\s*"([a-z-]+)"/g)].map((m) => m[1]!);
}

/** The group ids in the rail source: the keys of `RAIL_GROUP_LABELS`. */
export function groupIds(railSource: string): string[] {
  const body = /RAIL_GROUP_LABELS[^=]*=\s*\{([^}]*)\}/.exec(railSource)?.[1] ?? "";
  return [...body.matchAll(/^\s*([a-z-]+):/gm)].map((m) => m[1]!);
}

/** Compare the main tabs and group headings with the guide records. */
export function checkGuides(input: {
  railSource: string;
  guides: ReadonlyArray<GuideLike>;
  /** Guide ids on `origin/main`. A guide not in this list is new and needs `introducedIn` and `news`. */
  baseIds?: ReadonlyArray<string> | undefined;
}): GuideCheck {
  const reasons: string[] = [];
  const byId = new Map(input.guides.map((g) => [String(g.id), g]));
  const tabs = tabIds(input.railSource);
  const groups = groupIds(input.railSource).map((id) => `group-${id}`);
  if (tabs.length === 0) reasons.push(`No tabs found in ${RAIL_FILE}; the check cannot read it`);
  for (const id of new Set(tabs.concat(groups))) {
    const guide = byId.get(id);
    if (!guide) {
      reasons.push(`"${id}" has no guide record in ${GUIDES_FILE}`);
      continue;
    }
    if (typeof guide.line !== "string" || guide.line.trim() === "") {
      reasons.push(`Guide "${id}" has no line`);
    }
    const moves = Array.isArray(guide.moves) ? guide.moves.length : 0;
    // A heading may explain its term instead of giving a tip.
    const explains = id.startsWith("group-") && typeof guide.about === "string";
    if ((moves < 1 && !explains) || moves > 3)
      reasons.push(`Guide "${id}" needs 1 to 3 pro moves (has ${moves})`);
    // A main tab also needs Help questions. A group heading does not.
    if (!id.startsWith("group-")) {
      const questions = Array.isArray(guide.questions) ? guide.questions.length : 0;
      if (questions < MIN_QUESTIONS)
        reasons.push(
          `Guide "${id}" needs ${MIN_QUESTIONS} or more Help questions (has ${questions})`,
        );
    }
  }
  for (const guide of input.guides) {
    const id = String(guide.id);
    if (!input.baseIds || input.baseIds.includes(id)) continue;
    if (typeof guide.introducedIn !== "string" || !guide.news)
      reasons.push(
        `New guide "${id}" needs introducedIn and news, so the update spotlight shows it`,
      );
  }
  return { ok: reasons.length === 0, reasons };
}

/** The ids in a guides source: the first argument of every `guide(...)` call. */
export function guideIds(source: string): string[] {
  return [...source.matchAll(/^\s*guide\(\s*"([a-z-]+)"/gm)].map((m) => m[1]!);
}

/** Guide ids on origin/main, or undefined when Git cannot show that file (the new-guide rule is skipped). */
function baseGuideIds(): string[] | undefined {
  try {
    const source = NodeChildProcess.execFileSync("git", ["show", `origin/main:${GUIDES_FILE}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return guideIds(source);
  } catch {
    return undefined;
  }
}

async function main() {
  const root = process.cwd();
  const railSource = NodeFS.readFileSync(NodePath.join(root, RAIL_FILE), "utf8");
  const module = (await import(NodeURL.pathToFileURL(NodePath.join(root, GUIDES_FILE)).href)) as {
    GUIDES: ReadonlyArray<GuideLike>;
  };
  const result = checkGuides({ railSource, guides: module.GUIDES, baseIds: baseGuideIds() });
  if (result.ok) {
    console.log("PASS");
    return;
  }
  console.log(
    `FAIL: guides\n${result.reasons.map((r) => `- ${r}`).join("\n")}\n` +
      `Fix: add a record for each one to ${GUIDES_FILE} (name, line, 1 to 3 pro moves, 3 or more Help questions).`,
  );
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === NodeURL.pathToFileURL(process.argv[1]).href) {
  void main();
}
