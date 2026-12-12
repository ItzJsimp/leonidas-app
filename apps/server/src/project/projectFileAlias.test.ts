// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import { resolveProjectFileName } from "./projectFileAlias.ts";

const roots: string[] = [];
const makeRoot = (files: Record<string, string>) => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "project-file-"));
  roots.push(root);
  for (const [name, text] of Object.entries(files)) {
    NodeFS.writeFileSync(NodePath.join(root, name), text);
  }
  return root;
};
const untracked = async () => false;
const tracked = async () => true;

afterEach(() => {
  for (const root of roots.splice(0)) NodeFS.rmSync(root, { recursive: true, force: true });
});

describe("resolveProjectFileName", () => {
  it("passes other files through", async () => {
    expect(await resolveProjectFileName(makeRoot({}), "src/a.ts", untracked)).toBe("src/a.ts");
  });

  it("uses leonidas.json when it exists and leaves t3.json alone", async () => {
    const root = makeRoot({ "leonidas.json": "{}", "t3.json": "{}" });
    expect(await resolveProjectFileName(root, "leonidas.json", untracked)).toBe("leonidas.json");
    expect(NodeFS.existsSync(NodePath.join(root, "t3.json"))).toBe(true);
  });

  it("renames an untracked t3.json", async () => {
    const root = makeRoot({ "t3.json": '{"scripts":[]}' });
    expect(await resolveProjectFileName(root, "leonidas.json", untracked)).toBe("leonidas.json");
    expect(NodeFS.readFileSync(NodePath.join(root, "leonidas.json"), "utf8")).toBe(
      '{"scripts":[]}',
    );
    expect(NodeFS.existsSync(NodePath.join(root, "t3.json"))).toBe(false);
  });

  it("keeps a tracked t3.json in place and reads it", async () => {
    const root = makeRoot({ "t3.json": "{}" });
    expect(await resolveProjectFileName(root, "leonidas.json", tracked)).toBe("t3.json");
    expect(NodeFS.existsSync(NodePath.join(root, "leonidas.json"))).toBe(false);
  });

  it("names leonidas.json when neither file exists", async () => {
    expect(await resolveProjectFileName(makeRoot({}), "leonidas.json", untracked)).toBe(
      "leonidas.json",
    );
  });
});
