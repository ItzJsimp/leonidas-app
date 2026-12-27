// @effect-diagnostics nodeBuiltinImport:off globalDate:off - temp folders are plain Node fixtures.
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { TASK_PROPERTY_TYPES, type TaskProperty } from "@t3tools/contracts";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { applyCardPatch, cardToTask, parseFrontmatter } from "./aiosCards.ts";
import {
  checkValues,
  editProperties,
  readAllProperties,
  readProperties,
  writeProperty,
} from "./taskProperties.ts";

let root = "";
beforeEach(() => {
  root = NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "task-props-")));
});
afterEach(() => NodeFS.rmSync(root, { recursive: true, force: true }));

const now = new Date(2026, 11, 26, 9, 0).getTime();
const read = (raw: string) => cardToTask({ fileName: "a.md", raw, mtimeMs: now, now });

const SAMPLES = {
  text: ["x_text", 'Say "hi": now'],
  number: ["x_number", "-12.5"],
  select: ["x_select", "Big"],
  multi_select: ["x_multi", ["Big", "Tiny one"]],
  date: ["x_date", "2026-12-31"],
  checkbox: ["x_checkbox", "true"],
  url: ["x_url", "https://example.com/a?b=1#c"],
  person: ["x_person", "Mob"],
} as const satisfies Record<
  (typeof TASK_PROPERTY_TYPES)[number],
  readonly [string, string | ReadonlyArray<string>]
>;

describe("card round trip", () => {
  const raw = `---
type: task
id: task-a
name: "A"
status: "Not started"
x_kept: "old"
some_script_key: [one, "two"]
nested_note:
  - first
  - second
---
# A
`;

  it("writes and reads a value of each type", () => {
    const props = Object.fromEntries(Object.values(SAMPLES));
    const next = applyCardPatch(raw, { actor: "Jake", props }, now);
    expect(read(next)?.props).toEqual({ x_kept: "old", ...props });
  });

  it("keeps frontmatter keys it does not know", () => {
    const next = applyCardPatch(raw, { actor: "Jake", status: "done", props: { x_new: "1" } }, now);
    expect(next).toContain('some_script_key: [one, "two"]\nnested_note:\n  - first\n  - second\n');
    expect(parseFrontmatter(next)?.fields.x_kept).toBe("old");
  });

  it("clears a value and leaves the others", () => {
    const next = applyCardPatch(raw, { actor: "Jake", props: { x_kept: null } }, now);
    expect(next).not.toMatch(/^x_kept/m);
    expect(read(next)?.props).toBeUndefined();
  });

  it("never writes a built-in key through props", () => {
    const next = applyCardPatch(raw, { actor: "Jake", props: { status: "Done" } }, now);
    expect(next).toBe(raw);
  });
});

describe("definitions", () => {
  it("adds, renames and deletes a property, one file per project", () => {
    const [size] = writeProperty(root, "app", null, { label: "Team size", type: "number" }, []);
    expect(size).toEqual({ key: "x_team_size", label: "Team size", type: "number" });
    writeProperty(root, "site", null, { label: "Team size", type: "text" }, []);
    writeProperty(root, "app", "x_team_size", { label: "People", type: "number" }, ["3"]);
    expect(readAllProperties(root)).toEqual({
      app: [{ key: "x_team_size", label: "People", type: "number" }],
      site: [{ key: "x_team_size", label: "Team size", type: "text" }],
    });
    expect(writeProperty(root, "app", "x_team_size", null, [])).toEqual([]);
  });

  it("gives each property its own key", () => {
    const first = editProperties([], null, { label: "予算", type: "text" }, []);
    const both = editProperties(first, null, { label: "担当", type: "text" }, []);
    expect(both.map((item) => item.key)).toEqual(["x_property", "x_property_2"]);
  });

  it("refuses a change that existing values do not fit", () => {
    const size: TaskProperty = { key: "x_s", label: "Size", type: "select", options: ["Big"] };
    expect(() =>
      editProperties([size], "x_s", { label: "Size", type: "select", options: ["Small"] }, ["Big"]),
    ).toThrow(/1 task has a value/);
    expect(() => editProperties([size], null, { label: "size", type: "text" }, [])).toThrow(
      /already/,
    );
    expect(() =>
      editProperties([], null, { label: "S", type: "select", options: ["a,b"] }, []),
    ).toThrow(/cannot use/);
  });

  it("never replaces a damaged file, and stays inside its folder", () => {
    writeProperty(root, "app", null, { label: "A", type: "text" }, []);
    const file = NodePath.join(root, ".leonidas", "properties", "app.json");
    NodeFS.writeFileSync(file, "{ broken");
    expect(readProperties(root, "app")).toEqual([]);
    expect(() => writeProperty(root, "app", null, { label: "B", type: "text" }, [])).toThrow(
      /damaged/,
    );
    expect(NodeFS.readFileSync(file, "utf8")).toBe("{ broken");
    expect(() => writeProperty(root, "../out", null, { label: "B", type: "text" }, [])).toThrow();
  });
});

describe("checkValues", () => {
  const all = TASK_PROPERTY_TYPES.map((type): TaskProperty => ({
    key: SAMPLES[type][0],
    label: type,
    type,
    ...(type.endsWith("select") ? { options: ["Big", "Tiny one"] } : {}),
  }));

  it("accepts each type and refuses values that do not fit", () => {
    expect(checkValues(all, Object.fromEntries(Object.values(SAMPLES)))).toBeNull();
    for (const bad of [
      { x_number: "12px" },
      { x_select: "Huge" },
      { x_multi: ["Huge"] },
      { x_date: "2026-02-30" },
      { x_checkbox: "yes" },
      { x_url: "javascript:alert(1)" },
      { x_unknown: "1" },
      { status: "Done" },
    ]) {
      expect(checkValues(all, bad)).not.toBeNull();
    }
    expect(checkValues([], { x_gone: null })).toBeNull();
  });
});
