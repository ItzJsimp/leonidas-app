// @effect-diagnostics nodeBuiltinImport:off - The test reads the workspace layout from disk.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const server = NodePath.resolve(import.meta.dirname, "..");
const packages = NodePath.resolve(server, "../../packages");

describe("server dev watch paths", () => {
  it("watches each package source folder, and no folder that holds node_modules", () => {
    const manifest = JSON.parse(NodeFS.readFileSync(NodePath.join(server, "package.json"), "utf8"));
    const watched = [...String(manifest.scripts.dev).matchAll(/--watch-path=(\S+)/g)].map(
      (match) => match[1]!,
    );
    const sources = NodeFS.readdirSync(packages)
      .filter((name) => NodeFS.existsSync(NodePath.join(packages, name, "src")))
      .map((name) => `../../packages/${name}/src`);
    // A new package must be added to the dev script, or its edits will not restart the server.
    expect(watched.toSorted()).toEqual(["package.json", "src", ...sources].toSorted());
  });
});
