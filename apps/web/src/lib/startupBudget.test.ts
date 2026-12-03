// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
// @ts-expect-error -- plain ESM script module without a .d.ts file
import * as StartupBudget from "../../scripts/check-startup-budget.mjs";
const { DEFAULT_STARTUP_BUDGET, evaluateStartupBudget } = StartupBudget;

const tempDirs: string[] = [];

function createFixture(input: {
  manifest: Record<string, { file: string; imports?: string[]; dynamicImports?: string[] }>;
  files: Record<string, string>;
}): string {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "leonidas-startup-budget-"));
  tempDirs.push(dir);
  NodeFS.mkdirSync(NodePath.join(dir, ".vite"), { recursive: true });
  NodeFS.writeFileSync(
    NodePath.join(dir, ".vite", "manifest.json"),
    JSON.stringify(input.manifest, null, 2),
  );
  for (const [relPath, content] of Object.entries(input.files)) {
    const abs = NodePath.join(dir, relPath);
    NodeFS.mkdirSync(NodePath.dirname(abs), { recursive: true });
    NodeFS.writeFileSync(abs, content);
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      NodeFS.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("evaluateStartupBudget", () => {
  it("passes when startup chunks stay within count, byte, and lazy-module budgets", () => {
    const dir = createFixture({
      manifest: {
        "index.html": {
          file: "assets/index.js",
          imports: ["_app.js"],
          dynamicImports: ["_lazy-katex.js"],
        },
        "_app.js": { file: "assets/app.js" },
        "_lazy-katex.js": { file: "assets/katex.js" },
        "src/routes/_chat.tsx?tsr-split=component": { file: "assets/_chat.js" },
        "src/routes/_chat.index.tsx?tsr-split=component": { file: "assets/_chat.index.js" },
      },
      files: {
        "assets/index.js": "export const init = 1;",
        "assets/index.js.br": "1234",
        "assets/app.js": "export const a = 1;",
        "assets/app.js.br": "1234",
        "assets/app.js.map": JSON.stringify({ sources: ["../../src/main.tsx"] }),
        "assets/_chat.js": "export const b = 2;",
        "assets/_chat.index.js": "export const c = 3;",
        "assets/katex.js": "export const lazy = 1;",
      },
    });

    const result = evaluateStartupBudget(dir, DEFAULT_STARTUP_BUDGET);
    expect(result.ok).toBe(true);
    expect(result.jsChunks).toHaveLength(4);
    expect(result.violations).toEqual([]);
  });

  it("fails when a forbidden lazy module reaches the startup graph or exceeds size budget", () => {
    const dir = createFixture({
      manifest: {
        "index.html": { file: "assets/index.js", imports: ["_app.js", "_markdown.js"] },
        "_app.js": { file: "assets/app.js" },
        "_markdown.js": { file: "assets/ChatMarkdown-123.js" },
        "src/routes/_chat.tsx?tsr-split=component": { file: "assets/_chat.js" },
        "src/routes/_chat.index.tsx?tsr-split=component": { file: "assets/_chat.index.js" },
      },
      files: {
        "assets/index.js": "x".repeat(200),
        "assets/index.js.br": "x".repeat(200),
        "assets/app.js": "export const a = 1;",
        "assets/app.js.map": JSON.stringify({
          sources: ["../../../../node_modules/@clerk/clerk-js/index.js"],
        }),
        "assets/ChatMarkdown-123.js": "export const m = 1;",
        "assets/_chat.js": "export const b = 2;",
        "assets/_chat.index.js": "export const c = 3;",
      },
    });

    const result = evaluateStartupBudget(dir, {
      ...DEFAULT_STARTUP_BUDGET,
      maxJsChunks: 3,
      maxJsBrotliBytes: 100,
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v: string) => v.includes("ChatMarkdown-123.js"))).toBe(true);
    expect(result.violations.some((v: string) => v.includes("@clerk"))).toBe(true);
    expect(result.violations.some((v: string) => v.includes("chunk count"))).toBe(true);
    expect(result.violations.some((v: string) => v.includes("brotli size"))).toBe(true);
  });
});
