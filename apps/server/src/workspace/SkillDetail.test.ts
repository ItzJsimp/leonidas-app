// @effect-diagnostics nodeBuiltinImport:off - a plain promise reader, run through Effect.tryPromise
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { isListedSkillFile, isSkillRoot, readSkillDetail, resolveNeed } from "./SkillDetail.ts";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => NodeFSP.rm(dir, { recursive: true, force: true })));
});

async function makeRoot() {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "skill-detail-"));
  dirs.push(root);
  await NodeFSP.mkdir(NodePath.join(root, ".agents", "skills", "demo"), { recursive: true });
  await NodeFSP.mkdir(NodePath.join(root, "scripts"));
  await NodeFSP.writeFile(NodePath.join(root, "scripts", "here.ps1"), "");
  const skillPath = NodePath.join(root, ".agents", "skills", "demo", "SKILL.md");
  await NodeFSP.writeFile(skillPath, "# Demo\nBody");
  await NodeFSP.writeFile(
    NodePath.join(root, ".agents", "library.json"),
    JSON.stringify({
      items: [
        {
          name: "demo",
          pack: "core",
          needs: ["scripts/here.ps1", "scripts/gone.ps1", "../outside.txt"],
          license: "MIT",
          credit: "Leonidas",
          version: "1.0.0",
        },
      ],
    }),
  );
  return { root, skillPath };
}

describe("isListedSkillFile", () => {
  const listed = [{ path: "/skills/a/SKILL.md" }];
  it("accepts a listed SKILL.md", () => {
    expect(isListedSkillFile("/skills/a/SKILL.md", listed)).toBe(true);
  });
  it("rejects a path no provider lists", () => {
    expect(isListedSkillFile("/skills/b/SKILL.md", listed)).toBe(false);
    expect(isListedSkillFile("/etc/passwd", listed)).toBe(false);
  });
  it("rejects traversal out of a listed folder and non SKILL.md files", () => {
    expect(isListedSkillFile("/skills/a/../b/SKILL.md", listed)).toBe(false);
    expect(isListedSkillFile("/skills/a/notes.md", [{ path: "/skills/a/notes.md" }])).toBe(false);
  });
});

describe("isSkillRoot", () => {
  const home = NodePath.resolve("/home/u");
  const listed = [{ path: NodePath.join(home, ".claude", "skills", "a", "SKILL.md") }];
  const aios = NodePath.resolve("/aios");

  it("accepts a project or AIOS root and the folder that holds a listed skill", () => {
    expect(isSkillRoot(aios, [aios], [])).toBe(true);
    expect(isSkillRoot(`${aios}${NodePath.sep}`, [aios], [])).toBe(true);
    expect(isSkillRoot(home, [], listed)).toBe(true);
  });

  it("rejects any other folder, even one inside or above a known root", () => {
    expect(isSkillRoot(NodePath.resolve("/etc"), [aios], listed)).toBe(false);
    expect(isSkillRoot(NodePath.join(aios, "sub"), [aios], listed)).toBe(false);
    expect(isSkillRoot(NodePath.resolve("/"), [aios], listed)).toBe(false);
  });
});

describe("resolveNeed", () => {
  it("keeps a path inside the root and refuses one that leaves it", () => {
    expect(resolveNeed("/root", "scripts/a.ps1")).toBe(NodePath.resolve("/root", "scripts/a.ps1"));
    expect(resolveNeed("/root", "../x")).toBeNull();
    expect(resolveNeed("/root", "/etc/passwd")).toBeNull();
  });
});

describe("readSkillDetail", () => {
  it("returns the text, the library entry and which needs exist", async () => {
    const { root, skillPath } = await makeRoot();
    const detail = await readSkillDetail(root, { path: skillPath, name: "demo" });
    expect(detail.text).toBe("# Demo\nBody");
    expect(detail.library).toEqual({
      pack: "core",
      license: "MIT",
      credit: "Leonidas",
      version: "1.0.0",
    });
    expect(detail.needs).toEqual([
      { path: "scripts/here.ps1", found: true },
      { path: "scripts/gone.ps1", found: false },
      { path: "../outside.txt", found: false },
    ]);
  });
  it("lists missing needs for every skill when no skill is given", async () => {
    const { root } = await makeRoot();
    const detail = await readSkillDetail(root);
    expect(detail.text).toBeNull();
    expect(detail.missing).toEqual({ demo: ["scripts/gone.ps1", "../outside.txt"] });
  });
  it("survives a missing library file", async () => {
    const { root, skillPath } = await makeRoot();
    await NodeFSP.rm(NodePath.join(root, ".agents", "library.json"));
    const detail = await readSkillDetail(root, { path: skillPath, name: "demo" });
    expect(detail.library).toBeNull();
    expect(detail.needs).toEqual([]);
  });
});
