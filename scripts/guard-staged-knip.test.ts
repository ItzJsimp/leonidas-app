import { describe, expect, it } from "@effect/vitest";

// @ts-expect-error The guard is a plain .mjs script with no type declarations.
import * as Guard from "./guard-staged-knip.mjs";

const { knipCheckWorkspaces, mayLeaveUnusedExport, touchedNames, touchedWorkspaces } = Guard;

const script =
  "knip --include files && knip --workspace apps/web --workspace packages/shared --exports";

describe("knipCheckWorkspaces", () => {
  it("reads every workspace from the knip:check script", () => {
    expect(knipCheckWorkspaces(script)).toEqual(["apps/web", "packages/shared"]);
  });
});

describe("touchedWorkspaces", () => {
  const workspaces = ["apps/web", "packages/shared"];

  it("checks only the workspaces that hold staged TypeScript", () => {
    expect(touchedWorkspaces(["apps/web/src/App.tsx", "apps/web/README.md"], workspaces)).toEqual([
      "apps/web",
    ]);
  });

  it("skips docs, scripts and unchecked folders", () => {
    expect(
      touchedWorkspaces(["README.md", "scripts/x.ts", "apps/webby/src/a.ts"], workspaces),
    ).toEqual([]);
  });
});

describe("touchedNames", () => {
  it("names new exports and names the file no longer mentions", () => {
    const names = touchedNames({
      added: "export const fresh = keep;",
      removed: "import { gone, keep } from './a';",
      after: "import { keep } from './a';\nexport const fresh = keep;",
    });
    expect([...names].toSorted()).toEqual(["fresh", "gone"]);
  });

  it("gives up on an export list", () => {
    expect(touchedNames({ added: "export { a } from './a';", removed: "", after: "" })).toBeNull();
    expect(touchedNames({ added: "export * from './a';", removed: "", after: "" })).toBeNull();
  });
});

describe("mayLeaveUnusedExport", () => {
  it("asks for knip when one file mentions an exported name", () => {
    expect(mayLeaveUnusedExport(new Set(["gone"]), ["a.ts:export function gone() {"])).toBe(true);
    expect(mayLeaveUnusedExport(new Set(["gone"]), ["a.ts:export { gone };"])).toBe(true);
  });

  it("skips knip when another file uses the name, or nothing exports it", () => {
    const used = ["a.ts:export const gone = 1;", "b.ts:import { gone } from './a';"];
    expect(mayLeaveUnusedExport(new Set(["gone"]), used)).toBe(false);
    expect(mayLeaveUnusedExport(new Set(["gone"]), ["a.ts:const gone = 1;"])).toBe(false);
    expect(mayLeaveUnusedExport(new Set(["gone"]), [])).toBe(false);
  });
});
