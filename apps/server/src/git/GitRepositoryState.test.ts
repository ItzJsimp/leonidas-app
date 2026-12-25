import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import { expect } from "vite-plus/test";

import * as ServerConfig from "../config.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as GitRepositoryState from "./GitRepositoryState.ts";

const layer = GitVcsDriver.layer.pipe(
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-git-state-test-" })),
  Layer.provideMerge(VcsProcess.layer),
  Layer.provideMerge(NodeServices.layer),
);

it.layer(layer)("GitRepositoryState", (it) => {
  const setup = Effect.gen(function* () {
    const git = yield* GitVcsDriver.GitVcsDriver;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-git-state-" });
    const repo = path.join(root, "repo");
    const tree = path.join(root, "tree");
    yield* fileSystem.makeDirectory(repo);
    const run = (cwd: string, ...args: string[]) =>
      git.execute({ operation: "test", cwd, args }).pipe(Effect.map((result) => result.stdout));
    yield* run(repo, "init", "-b", "main");
    yield* run(
      repo,
      "-c",
      "user.name=a",
      "-c",
      "user.email=a@b.c",
      "commit",
      "--allow-empty",
      "-mx",
    );
    yield* run(repo, "remote", "add", "origin", "https://github.com/acme/app.git");
    yield* run(repo, "worktree", "add", "-b", "feature/tree", tree);
    return { git, fileSystem, path, root, repo, tree, run };
  });

  it.effect("answers config keys as git config --get does", () =>
    Effect.gen(function* () {
      const { git, fileSystem, path, root, repo, run } = yield* setup;
      const included = path.join(root, "included");
      yield* fileSystem.writeFileString(included, '[remote "origin"]\n\tgh-resolved = base\n');
      yield* run(repo, "config", "include.path", included);
      yield* run(repo, "config", "branch.Feature/A.b.remote", "origin");
      yield* run(repo, "config", "--add", "t3.multi", "first");
      yield* run(repo, "config", "--add", "t3.multi", "last");
      yield* run(repo, "config", "t3.empty", "");
      yield* run(repo, "config", "t3.lines", " two\nlines ");
      const state = yield* (yield* GitRepositoryState.make()).read(repo);

      for (const key of [
        "branch.Feature/A.b.remote",
        "BRANCH.Feature/A.b.Remote",
        "branch.feature/a.b.remote",
        "remote.origin.url",
        "remote.origin.gh-resolved",
        "t3.multi",
        "t3.empty",
        "t3.lines",
        "t3.missing",
      ]) {
        expect([key, state.config(key)]).toEqual([key, yield* git.readConfigValue(repo, key)]);
      }
    }),
  );

  it.effect("shares a read between worktrees until their config can differ", () =>
    Effect.gen(function* () {
      const { repo, tree, run } = yield* setup;
      const reader = yield* GitRepositoryState.make();

      const first = yield* reader.read(repo);
      expect(yield* reader.read(tree)).toBe(first);
      expect(yield* reader.read(tree, { fresh: true })).not.toBe(first);

      yield* run(repo, "config", "extensions.worktreeConfig", "true");
      yield* run(tree, "config", "--worktree", "t3.where", "tree");
      yield* reader.invalidate(tree);
      expect((yield* reader.read(repo)).config("t3.where")).toBeNull();
      expect((yield* reader.read(tree)).config("t3.where")).toBe("tree");
    }),
  );
});
