/**
 * One repository's remotes, config and refs, read once and shared by pull request
 * lookups. The background sweeps ask about every branch of every worktree, and one
 * git process per branch per question added up to thousands of processes an hour.
 */
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";

const STATE_TTL = Duration.minutes(5);
const REPOSITORY_CAPACITY = 64;
const MAX_OUTPUT_BYTES = 64_000_000;
const REF_FORMAT = [
  "refname",
  "objectname",
  "upstream:short",
  "upstream:remotename",
  "upstream:remoteref",
  "symref",
]
  .map((field) => `%(${field})`)
  .join("%00");

export interface GitRef {
  readonly oid: string;
  readonly upstream: string;
  readonly upstreamRemote: string;
  readonly upstreamRef: string;
}

export interface GitRepositoryState {
  /** As `git remote` lists them. */
  readonly remoteNames: ReadonlyArray<string>;
  /** As `git config --get` answers: the last value wins, and an empty one is null. */
  readonly config: (key: string) => string | null;
  /** Local branches and remote-tracking refs, by full name. */
  readonly refs: ReadonlyMap<string, GitRef>;
  /** Of "origin", or else of the first remote. */
  readonly defaultBranch: string | null;
}

// Git lowercases the section and the variable name, but not the subsection between them.
function canonicalConfigKey(key: string): string {
  const first = key.indexOf(".");
  const last = key.lastIndexOf(".");
  return first === last
    ? key.toLowerCase()
    : `${key.slice(0, first).toLowerCase()}${key.slice(first, last)}${key.slice(last).toLowerCase()}`;
}

export const make = Effect.fn("GitRepositoryState.make")(function* () {
  const git = yield* GitVcsDriver.GitVcsDriver;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const load = Effect.fn("GitRepositoryState.load")(function* (cwd: string) {
    const run = (name: string, args: ReadonlyArray<string>) =>
      git
        .execute({
          operation: `GitManager.repositoryState.${name}`,
          cwd,
          args,
          maxOutputBytes: MAX_OUTPUT_BYTES,
        })
        .pipe(Effect.map((result) => result.stdout));
    // First and alone: a directory that is gone or is no repository fails here.
    const remotes = yield* run("remotes", ["remote"]);
    const [configList, refList] = yield* Effect.all(
      [
        run("config", ["config", "--list", "-z"]),
        run("refs", ["for-each-ref", `--format=${REF_FORMAT}`, "refs/heads", "refs/remotes"]),
      ],
      { concurrency: "unbounded" },
    );

    const config = new Map<string, string>();
    for (const entry of configList.split("\u0000")) {
      const newline = entry.indexOf("\n");
      if (newline < 0) config.set(entry, "");
      else config.set(entry.slice(0, newline), entry.slice(newline + 1));
    }
    // These can give two worktrees of one repository different config.
    const shareable =
      !/^(true|yes|on|1)?$/i.test(config.get("extensions.worktreeconfig") ?? "false") &&
      ![...config.keys()].some((key) => /^includeif\.(gitdir|gitdir\/i|onbranch):/.test(key));

    const refs = new Map<string, GitRef>();
    const symrefs = new Map<string, string>();
    for (const line of refList.split("\n")) {
      const [name, oid, upstream = "", upstreamRemote = "", upstreamRef = "", symref = ""] =
        line.split("\u0000");
      if (!name || !oid) continue;
      refs.set(name, { oid, upstream, upstreamRemote, upstreamRef });
      if (symref) symrefs.set(name, symref);
    }

    const remoteNames = remotes
      .split("\n")
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    const defaultRemote = remoteNames.includes("origin") ? "origin" : remoteNames[0];
    let defaultBranch: string | null = null;
    if (defaultRemote !== undefined) {
      const prefix = `refs/remotes/${defaultRemote}/`;
      const target = symrefs.get(`${prefix}HEAD`);
      if (target?.startsWith(prefix)) {
        defaultBranch = target.slice(prefix.length);
      } else if (target === undefined) {
        // for-each-ref leaves out a HEAD that points at a deleted branch, so ask git.
        defaultBranch = yield* git
          .resolveDefaultBranchName(cwd, defaultRemote)
          .pipe(Effect.orElseSucceed(() => null));
      }
    }

    const state: GitRepositoryState = {
      remoteNames,
      config: (key) => config.get(canonicalConfigKey(key))?.trim() || null,
      refs,
      defaultBranch,
    };
    return { state, shareable };
  });

  // The directory that worktrees of one repository share, found without starting git.
  // Anything unusual gives the cwd itself, which shares with nothing.
  const findRepositoryKey = Effect.fn("GitRepositoryState.repositoryKey")(function* (cwd: string) {
    if (process.env.GIT_DIR || process.env.GIT_COMMON_DIR) return cwd;
    if ((yield* fileSystem.stat(cwd)).type !== "Directory") return cwd;
    for (let directory = cwd; ; directory = path.dirname(directory)) {
      const dotGit = path.join(directory, ".git");
      const info = yield* fileSystem.stat(dotGit).pipe(Effect.orElseSucceed(() => null));
      if (info === null) {
        if (path.dirname(directory) === directory) return cwd;
        continue;
      }
      let gitDir = dotGit;
      if (info.type !== "Directory") {
        const pointer = (yield* fileSystem.readFileString(dotGit)).trim();
        gitDir = path.resolve(directory, pointer.replace(/^gitdir:\s*/, ""));
      }
      if (!(yield* fileSystem.exists(path.join(gitDir, "HEAD")))) return cwd;
      const common = yield* fileSystem
        .readFileString(path.join(gitDir, "commondir"))
        .pipe(Effect.orElseSucceed(() => "."));
      return yield* fileSystem.realPath(path.resolve(gitDir, common.trim()));
    }
  });
  const repositoryKey = (cwd: string) =>
    findRepositoryKey(cwd).pipe(Effect.orElseSucceed(() => cwd));

  interface Repository {
    readonly lock: Semaphore.Semaphore;
    generation: number;
    // Under "" for every worktree, or under one cwd when its config may differ.
    readonly reads: Map<
      string,
      { readonly state: GitRepositoryState; readonly readAtMs: number; readonly order: number }
    >;
  }
  const repositories = new Map<string, Repository>();
  let order = 0;

  /**
   * The state, at most five minutes old. `fresh` accepts only a read that started
   * after this call; concurrent callers that ask for one share the next read.
   */
  const read = Effect.fn("GitRepositoryState.read")(function* (
    cwd: string,
    options?: { readonly fresh?: boolean },
  ) {
    const asked = ++order;
    const key = yield* repositoryKey(cwd);
    let repository = repositories.get(key);
    if (repository === undefined) {
      repository = { lock: Semaphore.makeUnsafe(1), generation: 0, reads: new Map() };
      if (repositories.size >= REPOSITORY_CAPACITY) {
        repositories.delete(repositories.keys().next().value!);
      }
      repositories.set(key, repository);
    }
    const { lock, reads } = repository;
    const slot = repository;
    const usable = (nowMs: number) => {
      const found = reads.get(cwd) ?? reads.get("");
      if (found === undefined) return undefined;
      const current = options?.fresh
        ? found.order > asked
        : nowMs - found.readAtMs < Duration.toMillis(STATE_TTL);
      return current ? found.state : undefined;
    };
    const ready = usable(yield* Clock.currentTimeMillis);
    if (ready !== undefined) return ready;
    return yield* lock.withPermits(1)(
      Effect.gen(function* () {
        const readAtMs = yield* Clock.currentTimeMillis;
        const shared = usable(readAtMs);
        if (shared !== undefined) return shared;
        const started = ++order;
        const generation = slot.generation;
        const { state, shareable } = yield* load(cwd);
        // A read that started before a T3 git action must not outlive it.
        if (slot.generation === generation) {
          if (shareable) reads.clear();
          else reads.delete("");
          reads.set(shareable ? "" : cwd, { state, readAtMs, order: started });
        }
        return state;
      }),
    );
  });

  const invalidate = (cwd: string) =>
    repositoryKey(cwd).pipe(
      Effect.map((key) => {
        const repository = repositories.get(key);
        if (repository === undefined) return;
        repository.generation++;
        repository.reads.clear();
      }),
    );

  return { read, invalidate };
});
