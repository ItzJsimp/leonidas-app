import { describe, expect, it } from "@effect/vitest";

// @ts-expect-error The guard is a plain .mjs script with no type declarations.
import { knipCheckWorkspaces, touchedWorkspaces } from "./guard-staged-knip.mjs";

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
