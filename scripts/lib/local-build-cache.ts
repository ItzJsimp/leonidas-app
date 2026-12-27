// @effect-diagnostics nodeBuiltinImport:off - Build config runs before an Effect runtime exists.
// Skips repeated work in a local build (LEONIDAS_LOCAL_BUILD=1, set by Stage-LocalRuntime.ps1).
// Every key is a hash of the content that goes in, so a changed input can only miss, never serve old output.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";

import type { Plugin } from "vite-plus";

const MAX_ROWS = 10_000;

/** Hashes each part with its length, so ["ab", "c"] and ["a", "bc"] differ. */
export function contentKey(parts: ReadonlyArray<string | Uint8Array>): string {
  const hash = NodeCrypto.createHash("sha256");
  for (const part of parts) hash.update(`${Buffer.byteLength(part)}:`).update(part);
  return hash.digest("hex");
}

export interface LocalBuildCache {
  readonly get: (key: string) => string | undefined;
  readonly set: (key: string, value: string) => void;
  readonly close: () => void;
}

/** One SQLite file: reading 2,500 small files took longer than the bundler itself. */
export function openLocalBuildCache(file: string): LocalBuildCache {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  const open = () => {
    const db = new NodeSqlite.DatabaseSync(file);
    try {
      db.exec(
        "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA mmap_size=1073741824; CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
      );
      return db;
    } catch (error) {
      // Windows cannot delete a file that is still open.
      db.close();
      throw error;
    }
  };
  let db: NodeSqlite.DatabaseSync;
  try {
    db = open();
  } catch {
    // A damaged cache costs one full build, never a failed one.
    for (const suffix of ["", "-wal", "-shm"]) NodeFS.rmSync(`${file}${suffix}`, { force: true });
    db = open();
  }
  const select = db.prepare("SELECT value FROM entries WHERE key = ?");
  const insert = db.prepare("INSERT OR REPLACE INTO entries (key, value) VALUES (?, ?)");
  const used = new Set<string>();
  return {
    get: (key) => {
      used.add(key);
      return select.get(key)?.value as string | undefined;
    },
    set: (key, value) => {
      used.add(key);
      insert.run(key, value);
    },
    close: () => {
      const rows = db.prepare("SELECT count(*) AS n FROM entries").get()?.n as number;
      if (rows > MAX_ROWS) {
        const remove = db.prepare("DELETE FROM entries WHERE key = ?");
        const keys = db.prepare("SELECT key FROM entries").all() as Array<{ key: string }>;
        db.exec("BEGIN");
        for (const { key } of keys) if (!used.has(key)) remove.run(key);
        db.exec("COMMIT");
      }
      db.close();
    },
  };
}

/**
 * Writes the repo files in a bundle, so local-build.ts can prove that its key covers them.
 * Does nothing unless local-build.ts names the file.
 */
export function recordInputsPlugin(root: string): Plugin {
  const file = process.env.LEONIDAS_LOCAL_BUILD_INPUTS;
  return {
    name: "leonidas:record-inputs",
    buildEnd(error) {
      if (!file || error) return;
      const paths = new Set<string>();
      for (const id of this.getModuleIds()) {
        const path = NodePath.relative(root, id.split("?", 1)[0]!).replaceAll("\\", "/");
        if (id.startsWith("\0") || path.startsWith("..") || NodePath.isAbsolute(path)) continue;
        if (!path.includes("node_modules/")) paths.add(path);
      }
      NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
      NodeFS.writeFileSync(file, JSON.stringify([...paths].sort()));
    },
  };
}

type TransformHandler = (code: string, id: string, options?: { moduleType?: string }) => unknown;

/**
 * Remembers what a plugin's transform returned for the same code, module and salt.
 * Use it only for a transform that reads nothing except its arguments. The salt must hold the tool
 * versions and the options of the plugin.
 */
export async function cacheTransform<
  P extends { name: string; transform?: unknown; closeBundle?: unknown },
>(
  pluginOrPromise: P | Promise<P>,
  options: { readonly file: string; readonly salt: string },
): Promise<P> {
  const plugin = await pluginOrPromise;
  const transform = plugin.transform as unknown as { handler: TransformHandler };
  const original = transform.handler;
  let cache: LocalBuildCache | undefined;
  // In place: plugin-babel sets transform.filter on this same object later.
  transform.handler = async function (this: unknown, code, id, transformOptions) {
    cache ??= openLocalBuildCache(options.file);
    const key = contentKey([options.salt, id, transformOptions?.moduleType ?? "", code]);
    const hit = cache.get(key);
    if (hit !== undefined) return JSON.parse(hit) ?? undefined;
    const result = (await original.call(this, code, id, transformOptions)) as
      | { code?: string; map?: unknown }
      | undefined;
    // The map stays text inside the entry, so a hit does not parse and print it again.
    const value = result && {
      code: result.code,
      map: result.map && typeof result.map !== "string" ? JSON.stringify(result.map) : result.map,
    };
    cache.set(key, JSON.stringify(value ?? null));
    return value;
  };
  if (plugin.closeBundle) throw new Error(`${plugin.name} already has a closeBundle hook.`);
  plugin.closeBundle = () => {
    cache?.close();
    cache = undefined;
  };
  return plugin;
}
