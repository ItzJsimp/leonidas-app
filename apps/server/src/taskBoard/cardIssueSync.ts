// @effect-diagnostics nodeBuiltinImport:off - card files are read with plain Node.
import type { TaskBoardTaskStatus } from "@t3tools/contracts";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { doneWhenItems, parseFrontmatter, statusFromCard } from "./aiosCards.ts";

/**
 * One-way sync from a card file to its GitHub issue. A card opts in with `issue: new`, a number or
 * a URL. The repository can be public, so only the title and the `## Done when` lines leave the card.
 */

const REPO = /^[\w.-]+\/[\w.-]+$/;
const ISSUE_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\/?$/;
const SENSITIVE = /simply[\s_-]*gersi|financ|\bcontacts?\b|[\w.+-]+@[\w-]+\.[a-z]{2,}/i;
const CLOSED = new Set<TaskBoardTaskStatus>(["done", "parked", "retired"]);

export type CardIssuePlan =
  | { readonly kind: "create"; readonly create: ReadonlyArray<string> }
  | { readonly kind: "commands"; readonly commands: ReadonlyArray<ReadonlyArray<string>> };

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const readText = (path: string) => {
  try {
    return NodeFS.readFileSync(path, "utf8");
  } catch {
    return "";
  }
};

/** A name from `contacts/<slug>.md`, in full or by first name. */
function namesContact(root: string, published: string): boolean {
  let files: string[];
  try {
    files = NodeFS.readdirSync(NodePath.join(root, "contacts"));
  } catch {
    return false;
  }
  const words = ` ${published.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return files.some((file) => {
    if (!file.endsWith(".md") || file === "contacts-index.md") return false;
    const parts = file.slice(0, -3).toLowerCase().split("-");
    return [parts.join(" "), parts[0]!].some(
      (name) => name.length >= 3 && words.includes(` ${name} `),
    );
  });
}

const projectRepo = (root: string, project: string) => {
  const slug = project.replace(/^projects\//i, "").replace(/(\/project\.md)?\/*$/i, "");
  if (!slug || slug.startsWith(".") || NodePath.basename(slug) !== slug) return "";
  const raw = readText(NodePath.join(root, "projects", slug, "project.md"));
  return text(parseFrontmatter(raw)?.fields.repo);
};

/**
 * The `gh` calls a card file needs now, or null. `previous` is its status before the write.
 * A private or sensitive card gets no call at all.
 */
export function planCardIssue(
  root: string,
  raw: string,
  previous: TaskBoardTaskStatus,
): CardIssuePlan | null {
  const parsed = parseFrontmatter(raw);
  const fields = parsed?.fields;
  const issue = text(fields?.issue);
  if (!parsed || !fields || !issue) return null;

  const tags = [fields.tags ?? []].flat().map((tag) => tag.toLowerCase());
  if (text(fields.private).toLowerCase() === "true" || tags.includes("private")) return null;
  if (SENSITIVE.test(raw)) return null;

  const status = statusFromCard(text(fields.status));
  const url = ISSUE_URL.exec(issue);
  const number = url?.[2] ?? /^#?(\d+)$/.exec(issue)?.[1];
  const repo = url?.[1] ?? projectRepo(root, text(fields.project));
  if (!REPO.test(repo)) return null;

  if (issue.toLowerCase() === "new") {
    const title = text(fields.name) || text(fields.title);
    const gates = doneWhenItems(parsed.body).map(
      (item) => `- [${item.done ? "x" : " "}] ${item.text}`,
    );
    const body = gates.length > 0 ? `## Done when\n${gates.join("\n")}` : "";
    if (!title || namesContact(root, `${title}\n${body}`)) return null;
    return {
      kind: "create",
      create: ["issue", "create", "--repo", repo, "--title", title, "--body", body],
    };
  }

  if (!number || status === previous) return null;
  const on = (verb: string, ...rest: string[]) => ["issue", verb, number, "--repo", repo, ...rest];
  if (!CLOSED.has(status)) {
    if (!CLOSED.has(previous)) return null;
    const unlabel = previous === "done" ? [] : [on("edit", "--remove-label", previous)];
    return { kind: "commands", commands: [on("reopen"), ...unlabel] };
  }
  if (status === "done") return { kind: "commands", commands: [on("close")] };
  return {
    kind: "commands",
    commands: [
      ["label", "create", status, "--repo", repo, "--force"],
      on("edit", "--add-label", status),
      on("close", "--reason", "not planned"),
    ],
  };
}

/** The URL `gh issue create` printed, and the calls that close it for an already closed card. */
export function createdIssue(stdout: string, raw: string) {
  const url = stdout.trim().split(/\s+/).at(-1) ?? "";
  return ISSUE_URL.test(url)
    ? { url, raw: raw.replace(/^issue:.*?(\r?)$/m, `issue: ${url}$1`) }
    : null;
}
