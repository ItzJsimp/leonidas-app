// @effect-diagnostics nodeBuiltinImport:off - The test writes change files into a temporary folder.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, expect, it } from "vite-plus/test";

import { localBuildStep } from "./local-build-step.ts";

const stateDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "local-step-"));
const changes = NodePath.join(stateDir, "local-runtime", "changes");
afterAll(() => NodeFS.rmSync(stateDir, { recursive: true, force: true }));

it("names the next step for each state of a branch", () => {
  const step = (tip?: string, branch = "task/one") => localBuildStep({ branch, tip, stateDir });
  NodeFS.mkdirSync(changes, { recursive: true });
  // Every other user: local builds are off, so nothing is said.
  expect(step()).toBeNull();
  NodeFS.writeFileSync(NodePath.join(stateDir, "local-runtime", "enabled"), "");
  expect(step(undefined, "main")).toBeNull();
  expect(step()).toContain("-Action Approve -Branch task/one -Task one");

  const change = { id: "one", branch: "task/one", sha: "aaaaaaaaaa" };
  NodeFS.writeFileSync(NodePath.join(changes, "one.json"), JSON.stringify(change));
  expect(step("aaaaaaaaaa")).toBeNull();
  expect(step("bbbbbbbbbb")).toContain("-Action Update -Id one");
});
