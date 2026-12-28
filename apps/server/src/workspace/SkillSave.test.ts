// @effect-diagnostics nodeBuiltinImport:off - real files in a temp folder
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { skillSaveFolders, writeSkill } from "./SkillSave.ts";

const home = NodePath.resolve("/home/u");
const cwd = NodePath.resolve("/work/app");
const provider = (driver: string, extra: object = {}) => ({
  driver,
  enabled: true,
  skills: [],
  ...extra,
});

describe("skillSaveFolders", () => {
  it("picks one project folder per engine kind, without repeats", () => {
    const folders = skillSaveFolders({
      scope: "project",
      cwd,
      home,
      env: {},
      providers: [
        provider("claudeAgent"),
        provider("codex"),
        provider("antigravity"),
        provider("ollama"),
      ],
    });
    expect(folders).toEqual([
      NodePath.join(cwd, ".claude", "skills"),
      NodePath.join(cwd, ".agents", "skills"),
    ]);
  });

  it("follows the folder an engine's user skills sit in, then the env, then the default", () => {
    const account = NodePath.resolve("/home/u/.claude-work");
    const folders = skillSaveFolders({
      scope: "user",
      cwd,
      home,
      env: { CODEX_HOME: NodePath.resolve("/codex") },
      providers: [
        provider("claudeAgent", {
          skills: [
            { path: NodePath.join(account, "skills", "a", "SKILL.md"), scope: "user" },
            {
              path: NodePath.join(account, "plugins", "p", "skills", "b", "SKILL.md"),
              scope: "user",
            },
          ],
        }),
        provider("codex"),
        provider("antigravity", { enabled: false }),
      ],
    });
    expect(folders).toEqual([NodePath.join(account, "skills"), NodePath.resolve("/codex/skills")]);
  });
});

describe("writeSkill", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => NodeFSP.rm(dir, { recursive: true, force: true })),
    );
  });
  const fields = {
    name: "weekly-review",
    does: "Review the week",
    useWhen: "Friday",
    job: "plan",
    steps: ["List it"],
  };

  it("writes one SKILL.md per folder and refuses a name that exists anywhere", async () => {
    const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "skill-save-"));
    dirs.push(root);
    const [a, b] = [NodePath.join(root, "a"), NodePath.join(root, "b")];
    const saved = await writeSkill([a, b], fields);
    expect(saved).toEqual({
      paths: [
        NodePath.join(a, "weekly-review", "SKILL.md"),
        NodePath.join(b, "weekly-review", "SKILL.md"),
      ],
    });
    expect(await NodeFSP.readFile(NodePath.join(b, "weekly-review", "SKILL.md"), "utf8")).toContain(
      "name: weekly-review",
    );
    const c = NodePath.join(root, "c");
    expect(await writeSkill([c, a], fields)).toMatchObject({
      problem: expect.stringMatching(/already exists/),
    });
    await expect(NodeFSP.stat(NodePath.join(c, "weekly-review"))).rejects.toThrow();
  });

  it("refuses bad fields and no folders before it writes", async () => {
    expect(await writeSkill(["/x"], { ...fields, name: "../x" })).toMatchObject({
      problem: expect.any(String),
    });
    expect(await writeSkill([], fields)).toMatchObject({
      problem: expect.stringMatching(/Connect/),
    });
  });
});
