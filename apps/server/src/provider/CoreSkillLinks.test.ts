import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";

import * as HostProcess from "@t3tools/shared/HostProcess";

import { symlinksSupported } from "@t3tools/shared/testing/symlinks";

import {
  CORE_SKILLS_MANIFEST_FILE,
  CORE_SKILLS_RESYNC_DELAY,
  CORE_SKILLS_STAGING_DIR,
  readCoreSkillUpdate,
  takeCoreSkill,
  syncAiosCoreSkills,
  syncCoreSkillLinks,
  syncProviderCoreSkills,
} from "./CoreSkillLinks.ts";

const setup = Effect.fn("CoreSkillLinks.test.setup")(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "core-skill-links-" });
  const sourceDir = path.join(root, "source");
  const targetDir = path.join(root, "home", "skills");
  const write = (relative: string, text: string) =>
    Effect.gen(function* () {
      const file = path.join(root, relative);
      yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true });
      yield* fileSystem.writeFileString(file, text);
    });
  const read = (relative: string) => fileSystem.readFileString(path.join(root, relative));
  const sync = () => syncCoreSkillLinks({ sourceDir, targetDir });
  const actions = (report: Effect.Success<ReturnType<typeof sync>>) =>
    Object.fromEntries(report.outcomes.map((o) => [o.name, o.action]));
  return { fileSystem, path, root, write, read, sync, actions, targetDir };
});

it.layer(NodeServices.layer)("CoreSkillLinks", (it) => {
  describe("syncCoreSkillLinks", () => {
    it.effect("installs every core skill and records a manifest row", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          yield* t.write("source/alpha/SKILL.md", "alpha v1");
          yield* t.write("source/alpha/scripts/run.py", "print(1)");
          yield* t.write("source/beta/SKILL.md", "beta v1");
          const report = yield* t.sync();
          expect(t.actions(report)).toEqual({ alpha: "installed", beta: "installed" });
          expect(yield* t.read("home/skills/alpha/scripts/run.py")).toBe("print(1)");
          const manifest = JSON.parse(yield* t.read(`home/skills/${CORE_SKILLS_MANIFEST_FILE}`));
          expect(Object.keys(manifest.skills).toSorted()).toEqual(["alpha", "beta"]);
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "unchanged", beta: "unchanged" });
        }),
      ),
    );

    it.effect("updates an untouched skill when the release changes it", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          yield* t.write("source/alpha/SKILL.md", "alpha v1");
          yield* t.sync();
          yield* t.write("source/alpha/SKILL.md", "alpha v2");
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "updated" });
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("alpha v2");
        }),
      ),
    );

    it.effect("never overwrites a skill the user edited", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          yield* t.write("source/alpha/SKILL.md", "alpha v1");
          yield* t.sync();
          yield* t.write("home/skills/alpha/SKILL.md", "my edit");
          yield* t.write("source/alpha/SKILL.md", "alpha v2");
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "kept-edited" });
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("my edit");
          // Still reported on the next run, because the manifest keeps the old hash.
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "kept-edited" });
        }),
      ),
    );

    it.effect("never touches a user skill that has a core name", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          yield* t.write("home/skills/alpha/SKILL.md", "user alpha");
          yield* t.write("source/alpha/SKILL.md", "core alpha");
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "kept-user" });
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("user alpha");
          const manifest = JSON.parse(yield* t.read(`home/skills/${CORE_SKILLS_MANIFEST_FILE}`));
          expect(manifest.skills).toEqual({});
        }),
      ),
    );

    it.effect.skipIf(!symlinksSupported)("leaves a linked skill folder alone", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          yield* t.write("source/alpha/SKILL.md", "alpha");
          yield* t.write("repo/keep.md", "keep");
          yield* t.fileSystem.makeDirectory(t.path.join(t.root, "home"), { recursive: true });
          yield* t.fileSystem.symlink(t.path.join(t.root, "repo"), t.targetDir);
          expect(t.actions(yield* t.sync())).toEqual({});
          expect(yield* t.fileSystem.readDirectory(t.path.join(t.root, "repo"))).toEqual([
            "keep.md",
          ]);
        }),
      ),
    );

    it.effect("finishes an install that stopped part way", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          yield* t.write("source/alpha/SKILL.md", "alpha");
          // The state after a stop: the row is saved, the folder is still in staging.
          yield* t.write(
            `home/skills/${CORE_SKILLS_MANIFEST_FILE}`,
            '{"version":1,"skills":{"alpha":"abc"}}',
          );
          yield* t.write(`home/${CORE_SKILLS_STAGING_DIR}/new/alpha/SKILL.md`, "half");
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "installed" });
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("alpha");
          const staging = t.path.join(t.root, "home", CORE_SKILLS_STAGING_DIR);
          expect(yield* t.fileSystem.exists(staging)).toBe(false);
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "unchanged" });
        }),
      ),
    );

    it.effect("removes a skill that left the core set, and keeps an edited one", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          yield* t.write("source/alpha/SKILL.md", "alpha");
          yield* t.write("source/beta/SKILL.md", "beta");
          yield* t.write("source/gamma/SKILL.md", "gamma");
          yield* t.sync();
          yield* t.write("home/skills/gamma/SKILL.md", "my gamma");
          yield* t.fileSystem.remove(t.path.join(t.root, "source/beta"), { recursive: true });
          yield* t.fileSystem.remove(t.path.join(t.root, "source/gamma"), { recursive: true });
          const actions = t.actions(yield* t.sync());
          expect(actions).toEqual({ alpha: "unchanged", beta: "removed", gamma: "kept-edited" });
          expect(yield* t.fileSystem.exists(t.path.join(t.targetDir, "beta"))).toBe(false);
          expect(yield* t.read("home/skills/gamma/SKILL.md")).toBe("my gamma");
          const manifest = JSON.parse(yield* t.read(`home/skills/${CORE_SKILLS_MANIFEST_FILE}`));
          expect(Object.keys(manifest.skills)).toEqual(["alpha"]);
        }),
      ),
    );
  });

  describe("skill updates", () => {
    const skillFile = (t: Effect.Success<ReturnType<typeof setup>>) =>
      t.path.join(t.targetDir, "alpha", "SKILL.md");

    it.effect("tells an edited copy with a newer core version from the other cases", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          const sourceDir = t.path.join(t.root, "source");
          const update = () => readCoreSkillUpdate({ sourceDir, skillFile: skillFile(t) });
          yield* t.write("source/alpha/SKILL.md", "alpha v1");
          yield* t.sync();
          expect(yield* update()).toBeNull();
          yield* t.write("home/skills/alpha/SKILL.md", "alpha mine");
          // Edited, but core did not change since the install: only the user's own change.
          expect(yield* update()).toBeNull();
          yield* t.write("source/alpha/SKILL.md", "alpha v2");
          expect(yield* update()).toMatchObject({ kind: "update", coreText: "alpha v2" });
          // A same-name skill that no manifest row covers is the user's own override.
          yield* t.write("home/skills/beta/SKILL.md", "beta mine");
          yield* t.write("source/beta/SKILL.md", "beta core");
          expect(
            yield* readCoreSkillUpdate({
              sourceDir,
              skillFile: t.path.join(t.targetDir, "beta", "SKILL.md"),
            }),
          ).toMatchObject({ kind: "differs" });
        }),
      ),
    );

    it.effect("take new keeps a backup of the user's copy and makes the next sync quiet", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          const sourceDir = t.path.join(t.root, "source");
          yield* t.write("source/alpha/SKILL.md", "alpha v1");
          yield* t.sync();
          yield* t.write("home/skills/alpha/SKILL.md", "alpha mine");
          yield* t.write("source/alpha/SKILL.md", "alpha v2");
          const backup = yield* takeCoreSkill({ sourceDir, skillFile: skillFile(t) });
          expect(yield* t.fileSystem.readFileString(t.path.join(backup, "SKILL.md"))).toBe(
            "alpha mine",
          );
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("alpha v2");
          expect(backup.includes(".leonidas-skill-backups")).toBe(true);
          expect(t.actions(yield* t.sync())).toEqual({ alpha: "unchanged" });
          expect(yield* readCoreSkillUpdate({ sourceDir, skillFile: skillFile(t) })).toBeNull();
        }),
      ),
    );
  });

  describe("syncAiosCoreSkills", () => {
    it.effect("refreshes only a folder that holds the manifest, and keeps an edited copy", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          const aios = "aios";
          const plain = "plain";
          const run = syncAiosCoreSkills({
            roots: [t.path.join(t.root, aios), t.path.join(t.root, plain), ""],
          }).pipe(
            Effect.provideService(HostProcess.Environment, {
              LEONIDAS_CORE_SKILLS_PLUGIN_DIR: t.root,
            }),
          );
          yield* t.write("skills/alpha/SKILL.md", "alpha v1");
          yield* t.write("skills/beta/SKILL.md", "beta v1");
          // A template copy: installed once through the same code the export mirrors.
          yield* syncCoreSkillLinks({
            sourceDir: t.path.join(t.root, "skills"),
            targetDir: t.path.join(t.root, aios, ".agents", "skills"),
          });
          yield* t.write("aios/.agents/skills/beta/SKILL.md", "beta edited by the user");
          yield* t.write("skills/alpha/SKILL.md", "alpha v2");
          yield* t.write("skills/beta/SKILL.md", "beta v2");
          const fiber = yield* Effect.forkChild(run);
          yield* TestClock.adjust("89 seconds");
          expect(yield* t.read("aios/.agents/skills/alpha/SKILL.md")).toBe("alpha v1");
          yield* TestClock.adjust(CORE_SKILLS_RESYNC_DELAY);
          yield* Fiber.join(fiber);
          expect(yield* t.read("aios/.agents/skills/alpha/SKILL.md")).toBe("alpha v2");
          expect(yield* t.read("aios/.agents/skills/beta/SKILL.md")).toBe(
            "beta edited by the user",
          );
          // A folder with no manifest is never written to.
          expect(yield* t.fileSystem.exists(t.path.join(t.root, plain))).toBe(false);
        }),
      ),
    );
  });

  describe("syncProviderCoreSkills", () => {
    it.effect("installs at once, and delays a repeat sync so app start stays fast", () =>
      Effect.scoped(
        Effect.gen(function* () {
          const t = yield* setup();
          const sync = syncProviderCoreSkills({ provider: "Codex", targetDir: t.targetDir }).pipe(
            Effect.provideService(HostProcess.Environment, {
              LEONIDAS_CORE_SKILLS_PLUGIN_DIR: t.root,
            }),
          );
          yield* t.write("skills/alpha/SKILL.md", "alpha v1");
          yield* sync;
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("alpha v1");

          yield* t.write("skills/alpha/SKILL.md", "alpha v2");
          const repeat = yield* Effect.forkChild(sync);
          yield* TestClock.adjust("89 seconds");
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("alpha v1");
          yield* TestClock.adjust(CORE_SKILLS_RESYNC_DELAY);
          yield* Fiber.join(repeat);
          expect(yield* t.read("home/skills/alpha/SKILL.md")).toBe("alpha v2");
        }),
      ),
    );
  });
});
