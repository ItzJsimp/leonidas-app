// @effect-diagnostics nodeBuiltinImport:off - synchronous node APIs are used on purpose in this file.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import { applyNativeMove, planNativeMove } from "./nativeCardMove.ts";

const card = (id: string, project: string, kind?: string) =>
  [
    "---",
    "type: task",
    `id: ${id}`,
    `name: "${id}"`,
    'status: "Not started"',
    `project: "${project}"`,
    ...(kind ? [`kind: ${kind}`] : []),
    "---",
    `# ${id}`,
    "",
  ].join("\n");

describe("native card move", () => {
  let dir: string;
  let nativeRoot: string;
  let aiosRoot: string;

  beforeEach(() => {
    dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "native-move-"));
    nativeRoot = NodePath.join(dir, "task-board");
    aiosRoot = NodePath.join(dir, "aios");
    NodeFS.mkdirSync(NodePath.join(nativeRoot, "tasks"), { recursive: true });
    NodeFS.mkdirSync(NodePath.join(aiosRoot, "tasks"), { recursive: true });
    NodeFS.mkdirSync(NodePath.join(aiosRoot, "projects", "leonidas-app"), { recursive: true });
    const put = (name: string, raw: string) =>
      NodeFS.writeFileSync(NodePath.join(nativeRoot, "tasks", name), raw);
    put("a.md", card("task-a", "leonidas-app"));
    put("run.md", card("task-run", "leonidas-app", "agent_run"));
    put("code.md", card("task-code", "leonidas-code"));
    put("none.md", card("task-none", ""));
    put("dup.md", card("task-dup", "leonidas-app"));
    NodeFS.writeFileSync(
      NodePath.join(aiosRoot, "tasks", "dup.md"),
      card("task-dup", "leonidas-app"),
    );
  });

  afterEach(() => NodeFS.rmSync(dir, { recursive: true, force: true }));

  it("lists cards that name an AIOS project and writes nothing", () => {
    const plan = planNativeMove({ nativeRoot, aiosRoot });
    expect(plan.moves.map((item) => item.file)).toEqual(["a.md"]);
    expect(plan.skipped).toEqual(
      expect.arrayContaining([
        { file: "run.md", reason: "not_task_kind" },
        { file: "code.md", reason: "unknown_project", slug: "leonidas-code" },
        { file: "none.md", reason: "no_project" },
        { file: "dup.md", reason: "target_exists" },
      ]),
    );
    expect(NodeFS.readdirSync(NodePath.join(aiosRoot, "tasks"))).toEqual(["dup.md"]);
    expect(NodeFS.readdirSync(NodePath.join(nativeRoot, "tasks"))).toHaveLength(5);
  });

  it("maps a project name, moves the card and keeps its id", () => {
    const options = { nativeRoot, aiosRoot, slugMap: { "leonidas-code": "leonidas-app" } };
    const plan = planNativeMove(options);
    expect(plan.moves.map((item) => item.file)).toEqual(["a.md", "code.md"]);
    expect(applyNativeMove(options, plan)).toEqual({ moved: 2 });
    const moved = NodeFS.readFileSync(NodePath.join(aiosRoot, "tasks", "code.md"), "utf8");
    expect(moved).toContain("id: task-code");
    expect(moved).toContain('project: "leonidas-app"');
    expect(NodeFS.existsSync(NodePath.join(nativeRoot, "tasks", "code.md"))).toBe(false);
    expect(NodeFS.existsSync(NodePath.join(nativeRoot, "tasks", "run.md"))).toBe(true);
  });
});
