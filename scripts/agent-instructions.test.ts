// @effect-diagnostics nodeBuiltinImport:off - This test reads repository files with Node APIs.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

// The 2026-12 ablation (docs/operations/instruction-ablation-2026-12.md) found no gain from
// more always-loaded text. A rule that code can check goes into a guard, not into AGENTS.md.
const root = NodePath.resolve(import.meta.dirname, "..");
const read = (file: string) => NodeFS.readFileSync(NodePath.join(root, file), "utf8");

describe("always-loaded agent instructions", () => {
  it("keeps AGENTS.md under 3 KB", () => {
    expect(Buffer.byteLength(read("AGENTS.md"))).toBeLessThan(3_000);
  });

  it("imports no other in-repo file", () => {
    const imports = read("AGENTS.md")
      .split("\n")
      .filter((line) => /^@(?!\.\.\/)\S+\s*$/.test(line.trim()));
    expect(imports).toEqual([]);
  });

  it("links only to files that exist", () => {
    const links = [...read("AGENTS.md").matchAll(/\]\((\.\/[^)#\s]+)/g)].map((m) => m[1] ?? "");
    const missing = links.filter((link) => !NodeFS.existsSync(NodePath.join(root, link)));
    expect(missing).toEqual([]);
  });
});
