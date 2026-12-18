// @effect-diagnostics nodeBuiltinImport:off - synchronous node APIs are used on purpose in this file.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { readSavedViews, writeSavedViews } from "./savedViews.ts";

const roots: string[] = [];
const tempRoot = () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "views-"));
  roots.push(root);
  return root;
};
afterEach(() => {
  for (const root of roots.splice(0)) NodeFS.rmSync(root, { recursive: true, force: true });
});

const view = (id: string) => ({ id, name: `View ${id}`, prefs: '{"view":"board"}' });

describe("saved views", () => {
  it("reads nothing before the first save", () => {
    expect(readSavedViews(tempRoot(), "Jake")).toEqual([]);
  });

  it("keeps each member's list apart and replaces it whole", () => {
    const root = tempRoot();
    writeSavedViews(root, "Jake", [view("a"), view("b")]);
    writeSavedViews(root, "Sam", [view("c")]);
    writeSavedViews(root, "Jake", [view("b")]);
    expect(readSavedViews(root, "Jake").map((item) => item.id)).toEqual(["b"]);
    expect(readSavedViews(root, "Sam").map((item) => item.id)).toEqual(["c"]);
  });

  it("cannot be steered out of the views folder by a member name", () => {
    const root = tempRoot();
    writeSavedViews(root, "../../escape", [view("a")]);
    const files = NodeFS.readdirSync(NodePath.join(root, ".leonidas", "views"));
    expect(files).toHaveLength(1);
    expect(NodeFS.existsSync(NodePath.join(root, "escape.json"))).toBe(false);
  });

  it("reads a damaged file as no views and drops bad entries", () => {
    const root = tempRoot();
    writeSavedViews(root, "Jake", [view("a")]);
    const file = NodePath.join(root, ".leonidas", "views", "jake.json");
    NodeFS.writeFileSync(file, JSON.stringify([view("a"), { id: 1 }]));
    expect(readSavedViews(root, "Jake")).toEqual([view("a")]);
    NodeFS.writeFileSync(file, "{not json");
    expect(readSavedViews(root, "Jake")).toEqual([]);
  });
});
