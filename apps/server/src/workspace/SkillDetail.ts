// @effect-diagnostics nodeBuiltinImport:off - a plain promise reader, run through Effect.tryPromise
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

/** A SKILL.md larger than this is cut, so one odd file cannot flood the socket. */
const MAX_SKILL_BYTES = 256 * 1024;

export interface SkillDetailLibraryEntry {
  readonly pack: string;
  readonly license?: string;
  readonly credit?: string;
  readonly version?: string;
}

export interface SkillDetail {
  readonly text: string | null;
  readonly library: SkillDetailLibraryEntry | null;
  readonly needs: ReadonlyArray<{ readonly path: string; readonly found: boolean }>;
  /** Skill name to its missing `needs` paths, for every skill in the library. Only without a path. */
  readonly missing: Readonly<Record<string, ReadonlyArray<string>>>;
}

interface LibraryItem {
  readonly name: string;
  readonly pack?: string;
  readonly needs?: ReadonlyArray<string>;
  readonly license?: string;
  readonly credit?: string;
  readonly version?: string;
}

const sameFile = (left: string, right: string) =>
  NodePath.resolve(left) === NodePath.resolve(right);

/** True only for the SKILL.md of a skill the providers list. No other path may be read. */
export function isListedSkillFile(
  path: string,
  listed: ReadonlyArray<{ readonly path: string }>,
): boolean {
  return (
    NodePath.basename(path).toLowerCase() === "skill.md" &&
    listed.some((skill) => sameFile(skill.path, path))
  );
}

/**
 * True when `cwd` is a project root, the AIOS root, or the folder that holds a listed skill's
 * `.agents/skills` or `.claude/skills`. Any other folder could probe file existence on the host.
 */
export function isSkillRoot(
  cwd: string,
  roots: ReadonlyArray<string>,
  listed: ReadonlyArray<{ readonly path: string }>,
): boolean {
  const skillRoots = listed.flatMap(
    (skill) => /^(.*?)[\\/]\.(?:agents|claude)[\\/]skills[\\/]/i.exec(skill.path)?.[1] ?? [],
  );
  return [...roots, ...skillRoots].some((root) => NodePath.relative(root, cwd) === "");
}

/** A `needs` path resolved inside the root, or null when it would leave the root. */
export function resolveNeed(root: string, need: string): string | null {
  const full = NodePath.resolve(root, need);
  const relative = NodePath.relative(root, full);
  return relative === "" || relative.startsWith("..") || NodePath.isAbsolute(relative)
    ? null
    : full;
}

const exists = (path: string) =>
  NodeFSP.access(path).then(
    () => true,
    () => false,
  );

async function readLibrary(root: string): Promise<ReadonlyArray<LibraryItem>> {
  try {
    const parsed = JSON.parse(
      await NodeFSP.readFile(NodePath.join(root, ".agents", "library.json"), "utf8"),
    );
    return Array.isArray(parsed?.items) ? (parsed.items as LibraryItem[]) : [];
  } catch {
    return [];
  }
}

const missingNeeds = async (root: string, needs: ReadonlyArray<string> = []) =>
  (
    await Promise.all(
      needs.map(async (need) => {
        const full = resolveNeed(root, need);
        return full !== null && (await exists(full)) ? null : need;
      }),
    )
  ).filter((need): need is string => need !== null);

/**
 * Reads what a skill page shows. With a `skill` (its listed SKILL.md path and name), returns the
 * file text and its library entry. Without one, returns which `needs` are missing for every skill.
 * The caller checks the path with {@link isListedSkillFile} first.
 */
export async function readSkillDetail(
  root: string,
  skill?: { readonly path: string; readonly name: string },
): Promise<SkillDetail> {
  const items = await readLibrary(root);
  if (!skill) {
    const entries = await Promise.all(
      items.map(async (item) => [item.name, await missingNeeds(root, item.needs)] as const),
    );
    return {
      text: null,
      library: null,
      needs: [],
      missing: Object.fromEntries(entries.filter(([, missing]) => missing.length > 0)),
    };
  }
  const item = items.find((candidate) => candidate.name === skill.name);
  const handle = await NodeFSP.open(skill.path, "r");
  let text: string;
  try {
    const buffer = Buffer.alloc(MAX_SKILL_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, MAX_SKILL_BYTES, 0);
    text = buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
  const missing = new Set(await missingNeeds(root, item?.needs));
  return {
    text,
    library: item
      ? {
          pack: item.pack ?? "",
          ...(item.license ? { license: item.license } : {}),
          ...(item.credit ? { credit: item.credit } : {}),
          ...(item.version ? { version: item.version } : {}),
        }
      : null,
    needs: (item?.needs ?? []).map((need) => ({ path: need, found: !missing.has(need) })),
    missing: {},
  };
}
