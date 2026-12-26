// @effect-diagnostics nodeBuiltinImport:off - a small sync reader of the AIOS memory index (node:sqlite, read-only).
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";

/** The index the AIOS builds (`scripts/Build-LeonidasMemoryIndex.py`): `memory_fts(path, name, desc, body)`. */
const INDEX_FILE = NodePath.join(".leonidas", "memory.sqlite");
export const MAX_READ_CHARS = 20_000;
const MAX_QUERY_CHARS = 500;

/** Folders read when the AIOS has no built index, most useful first, because the cap cuts the tail. */
const SCAN_FOLDERS = ["memory", "decisions", "wiki", "logs"];
// shortcut: 500 notes and 200 KB a note keep this synchronous read short, build the index in the app when bigger folders need it.
const SCAN_MAX_NOTES = 500;
const SCAN_MAX_CHARS = 200_000;
/** A note saved in a chat must be found soon after, so the scan is reused only for a burst of calls. */
const SCAN_TTL_MS = 10_000;

/** Logs and handoffs are raw history: a note that states the fact ranks above them. */
const HISTORY_WEIGHT = 0.8;

/** Words that match almost every note. The AIOS index builder drops the same kind of words. */
const STOP_WORDS = new Set(
  (
    "a an the and or of to in on at for is are was were be been it its this that what which who " +
    "how why when where does do did can should would with from by as into than then there their " +
    "they them we our he his she her my me i you your now"
  ).split(" "),
);

export interface MemoryHit {
  readonly path: string;
  readonly name: string;
  readonly description: string;
  readonly snippet: string;
  readonly score: number;
  /** First line of the file that holds a query word. Absent when the file is gone. */
  readonly line?: number;
}

function termsOf(query: string): ReadonlyArray<string> {
  const words = query
    .slice(0, MAX_QUERY_CHARS)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((term) => term.length > 1);
  const useful = words.filter((term) => !STOP_WORDS.has(term));
  // A query of only common words still searches, instead of finding nothing.
  return useful.length > 0 ? useful : words;
}

/** AIOS-relative paths of the notes under `folder`. Linked, hidden, `_staged` and retired folders stay out. */
function notePaths(root: string, folder: string, into: string[]): void {
  let entries: NodeFS.Dirent[];
  try {
    if (NodeFS.lstatSync(NodePath.join(root, folder)).isSymbolicLink()) return;
    entries = NodeFS.readdirSync(NodePath.join(root, folder), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (into.length >= SCAN_MAX_NOTES) return;
    if (/^[._]/.test(entry.name) || entry.isSymbolicLink()) continue;
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name !== "retired") notePaths(root, path, into);
    } else if (entry.name.endsWith(".md") && !entry.name.endsWith("-index.md")) into.push(path);
  }
}

const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

let scanned: {
  readonly root: string;
  readonly at: number;
  readonly db: NodeSqlite.DatabaseSync;
} | null = null;

/** The same table as the built index, in memory, from the notes on disk. Null when there are none. */
function scanIndex(root: string): NodeSqlite.DatabaseSync | null {
  if (scanned?.root === root && performance.now() - scanned.at < SCAN_TTL_MS) return scanned.db;
  scanned?.db.close();
  scanned = null;
  const paths: string[] = [];
  for (const folder of SCAN_FOLDERS) notePaths(root, folder, paths);
  if (paths.length === 0) return null;
  const db = new NodeSqlite.DatabaseSync(":memory:");
  db.exec(
    "CREATE VIRTUAL TABLE memory_fts USING fts5(path, name, desc, body, tokenize='porter unicode61')",
  );
  const insert = db.prepare("INSERT INTO memory_fts(path, name, desc, body) VALUES (?, ?, ?, ?)");
  for (const path of paths) {
    try {
      const text = NodeFS.readFileSync(NodePath.join(root, path), "utf8").slice(0, SCAN_MAX_CHARS);
      const head = FRONTMATTER.exec(text);
      const description = /^description:\s*"?(.*?)"?\s*$/m.exec(head?.[1] ?? "")?.[1] ?? "";
      const name = NodePath.basename(path, ".md").replace(/-/g, " ");
      insert.run(path, name, description, head ? text.slice(head[0].length) : text);
    } catch {
      // A note that vanished or cannot be read is skipped; the next scan retries it.
    }
  }
  scanned = { root, at: performance.now(), db };
  return db;
}

/**
 * Runs `use` on the built index, else on a scan of the notes, so memory works in a new AIOS too.
 * Null means there is no index and no note.
 */
function withIndex<A>(root: string, use: (db: NodeSqlite.DatabaseSync) => A): A | null {
  const file = NodePath.join(root, INDEX_FILE);
  if (!NodeFS.existsSync(file)) {
    const db = scanIndex(root);
    return db === null ? null : use(db);
  }
  const db = new NodeSqlite.DatabaseSync(file, { readOnly: true });
  try {
    return use(db);
  } finally {
    db.close();
  }
}

// shortcut: the first line with any query word, which is often the name line of the frontmatter. Skip frontmatter if agents need the body line.
function lineOf(root: string, path: string, terms: ReadonlyArray<string>): number | undefined {
  const full = NodePath.resolve(root, path);
  // The path comes from the index, but a bad index must not read outside the AIOS.
  if (!full.startsWith(NodePath.resolve(root) + NodePath.sep)) return undefined;
  try {
    const lines = NodeFS.readFileSync(full, "utf8").split(/\r?\n/);
    const at = lines.findIndex((line) => terms.some((term) => line.toLowerCase().includes(term)));
    return at < 0 ? undefined : at + 1;
  } catch {
    return undefined;
  }
}

/** Ranked hits, best first. `null` means there is no index and no note to scan. A query with no usable word finds nothing. */
export function searchMemory(
  root: string,
  query: string,
  limit: number,
): ReadonlyArray<MemoryHit> | null {
  const terms = termsOf(query);
  return withIndex(root, (db) => {
    if (terms.length === 0) return [];
    const rows = db
      .prepare(
        `SELECT path, name, desc, snippet(memory_fts, 3, '[', ']', ' ... ', 20) AS snip,
                bm25(memory_fts, 0.0, 4.0, 3.0, 1.0)
                  * (CASE WHEN path LIKE 'logs/%' OR path LIKE 'handoff-docs/%' THEN ${HISTORY_WEIGHT} ELSE 1 END) AS score
         FROM memory_fts WHERE memory_fts MATCH ? ORDER BY score LIMIT ?`,
      )
      .all(terms.map((term) => `"${term}"`).join(" OR "), limit) as ReadonlyArray<
      Record<string, string | number | null>
    >;
    return rows.map((row) => {
      const path = String(row.path ?? "");
      const line = lineOf(root, path, terms);
      return {
        path,
        name: String(row.name ?? ""),
        description: String(row.desc ?? ""),
        snippet: String(row.snip ?? ""),
        score: Number(row.score ?? 0),
        ...(line === undefined ? {} : { line }),
      };
    });
  });
}

export interface MemoryEntry {
  readonly path: string;
  readonly name: string;
  readonly description: string;
  readonly content: string;
  readonly truncated: boolean;
}

/**
 * One indexed entry by its exact path. It reads the index row, never the file system, so only
 * indexed memory can come back: a path like `../.env` finds nothing.
 */
export function readMemory(root: string, path: string): MemoryEntry | "not_built" | null {
  const entry = withIndex(
    root,
    (db) =>
      db
        .prepare("SELECT path, name, desc, body FROM memory_fts WHERE path = ? LIMIT 1")
        .get(path) as Record<string, string | null> | undefined,
  );
  if (entry === null) return "not_built";
  if (entry === undefined) return null;
  const body = String(entry.body ?? "");
  return {
    path: String(entry.path),
    name: String(entry.name ?? ""),
    description: String(entry.desc ?? ""),
    content: body.slice(0, MAX_READ_CHARS),
    truncated: body.length > MAX_READ_CHARS,
  };
}
