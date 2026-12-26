// @effect-diagnostics nodeBuiltinImport:off - Tests exercise the Node filesystem build boundary.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { Plugin } from "vite-plus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { resolveWebIconOverrides } from "./lib/brand-assets.ts";
import { cacheTransform, contentKey } from "./lib/local-build-cache.ts";
import { type Half, isInput, localBuild } from "./local-build.ts";

let root: string;
const file = (path: string) => NodePath.join(root, path);
const read = (path: string) => NodeFS.readFileSync(file(path), "utf8");
function write(path: string, text: string) {
  NodeFS.mkdirSync(NodePath.dirname(file(path)), { recursive: true });
  NodeFS.writeFileSync(file(path), text);
}
const git = (...args: string[]) =>
  NodeChildProcess.execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@invalid", "-c", "core.hooksPath=/dev/null", ...args],
    { cwd: root, stdio: "ignore" },
  );
function commit() {
  git("add", "-A");
  git("commit", "-qm", "x");
}

// Stands in for the bundlers: each output is the text of the sources that half reads.
const SOURCES: Record<Half, string[]> = {
  web: ["apps/web/src/main.ts", "packages/shared/src/both.ts"],
  server: ["apps/server/src/bin.ts", "packages/shared/src/both.ts"],
};
const OUTPUT: Record<Half, string> = {
  web: "apps/server/dist/client/index.html",
  server: "apps/server/dist/bin.mjs",
};
const bundle = (half: Half) => SOURCES[half].map(read).join("\n");

async function run(options: { env?: NodeJS.ProcessEnv; inputs?: string[]; fail?: Half } = {}) {
  const built: Half[] = [];
  await localBuild({
    root,
    env: options.env ?? {},
    log: () => {},
    build: async (half) => {
      built.push(half);
      if (half === "server") NodeFS.rmSync(file("apps/server/dist"), { recursive: true });
      if (options.fail === half) throw new Error(`${half} failed`);
      write(half === "web" ? "apps/web/dist/index.html" : OUTPUT.server, bundle(half));
      write(
        `node_modules/.cache/leonidas/${half}-inputs.json`,
        JSON.stringify(options.inputs ?? SOURCES[half]),
      );
    },
  });
  return built.sort();
}

beforeEach(async () => {
  root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "local-build-"));
  write(".gitignore", "node_modules/\napps/*/dist\n.env\n");
  write("apps/server/dist/.keep", "");
  for (const path of new Set([...SOURCES.web, ...SOURCES.server])) write(path, `first ${path}`);
  for (const path of ["pnpm-lock.yaml", "vite.config.ts", "docs/a.md", "apps/web/package.json"])
    write(path, "first");
  for (const icon of resolveWebIconOverrides("production", ".")) write(icon.sourceRelativePath, "");
  git("init", "-q");
  commit();
  expect(await run()).toEqual(["server", "web"]);
  expect(await run()).toEqual([]);
});
afterEach(() => NodeFS.rmSync(root, { recursive: true, force: true }));

describe("local build", () => {
  it.each<[string, Half[]]>([
    ["apps/web/src/main.ts", ["web"]],
    ["apps/web/src/new.ts", ["web"]],
    ["apps/server/src/bin.ts", ["server"]],
    ["packages/shared/src/both.ts", ["server", "web"]],
    ["pnpm-lock.yaml", ["server", "web"]],
    ["vite.config.ts", ["server", "web"]],
    ["apps/web/package.json", ["server", "web"]],
    ["a-folder-nobody-listed/x.ts", ["server", "web"]],
    ["docs/a.md", []],
  ])("never serves old output after a change in %s", async (path, halves) => {
    write(path, "second");
    commit();
    expect(await run()).toEqual(halves);
    for (const half of ["web", "server"] as const) expect(read(OUTPUT[half])).toBe(bundle(half));
    expect(await run()).toEqual([]);
  });

  it("builds a file that is changed but not committed, and does not remember it", async () => {
    write("apps/web/src/main.ts", "not committed");
    expect(await run()).toEqual(["server", "web"]);
    expect(read(OUTPUT.web)).toContain("not committed");
    git("checkout", "--", ".");
    expect(await run()).toEqual(["server", "web"]);
    expect(read(OUTPUT.web)).not.toContain("not committed");
  });

  it.each(["web", "server"] as const)(
    "builds again when another tool wrote over the %s output",
    async (half) => {
      write(OUTPUT[half], "from another commit");
      expect(await run()).toEqual([half]);
      expect(read(OUTPUT[half])).toBe(bundle(half));
    },
  );

  it("builds again after a failed build, even when the change goes away", async () => {
    write("apps/server/src/bin.ts", "broken");
    commit();
    await expect(run({ fail: "server" })).rejects.toThrow("server failed");
    git("reset", "-q", "--hard", "HEAD~1");
    expect(await run()).toContain("server");
    expect(read(OUTPUT.server)).toBe(bundle("server"));
  });

  it("builds again when a build setting changes, and not for a new chat", async () => {
    write(".env", "VITE_X=1");
    expect(await run()).toEqual(["server", "web"]);
    expect(await run({ env: { APP_VERSION: "2" } })).toEqual(["server", "web"]);
    expect(await run({ env: { APP_VERSION: "2", T3CODE_THREAD_ID: "other" } })).toEqual([]);
  });

  it("never reuses a half that read a file its key leaves out", async () => {
    write("apps/web/src/main.ts", "imports docs");
    commit();
    const inputs = [...SOURCES.web, "docs/a.md"];
    expect(await run({ inputs })).toEqual(["web"]);
    expect(await run({ inputs })).toEqual(["web"]);
  });

  it("does not save a half when the smoke test fails", async () => {
    write("apps/server/src/bin.ts", "does not start");
    commit();
    const input = { root, env: {}, log: () => {} };
    const build = async (half: Half) => write(OUTPUT[half], bundle(half));
    const smoke = async () => {
      throw new Error("smoke failed");
    };
    await expect(localBuild({ ...input, build, smoke })).rejects.toThrow("smoke failed");
    expect(await run()).toEqual(["server"]);
  });

  it("counts the files the build config reads from the other half", () => {
    expect(isInput("web", "apps/server/src/device/deviceToolVersions.json")).toBe(true);
    expect(isInput("web", "native/libghostty-vt/LICENSE")).toBe(true);
    expect(isInput("server", "apps/web/src/reactCompilerBailouts.ts")).toBe(true);
    expect(isInput("web", "apps/server/src/server.ts")).toBe(false);
  });
});

describe("transform cache", () => {
  const call = async (
    handler: (code: string, id: string) => { code: string; map: string },
    salt: string,
    code: string,
    id = "/a.tsx",
  ) => {
    const plugin = await cacheTransform(
      { name: "fake", transform: { handler } } as unknown as Plugin,
      { file: file("cache/transform.sqlite"), salt },
    );
    const transform = plugin.transform as unknown as { handler: typeof handler };
    const result = await transform.handler(code, id);
    await (plugin.closeBundle as () => void)();
    return result;
  };

  it("reuses an output only for the same code, module and tools", async () => {
    const compile = vi.fn((code: string, id: string) => ({ code: `${id}:${code}`, map: "{}" }));
    const first = await call(compile, "v1", "one");
    expect(await call(compile, "v1", "one")).toEqual(first);
    expect(compile).toHaveBeenCalledTimes(1);
    expect((await call(compile, "v1", "two")).code).toBe("/a.tsx:two");
    expect((await call(compile, "v1", "one", "/b.tsx")).code).toBe("/b.tsx:one");
    await call(compile, "v2", "one");
    expect(compile).toHaveBeenCalledTimes(4);
  });

  it("starts over when the cache file is damaged", async () => {
    write("cache/transform.sqlite", "not a database");
    expect((await call((code) => ({ code, map: "" }), "v1", "one")).code).toBe("one");
  });

  it("keeps neighbouring key parts apart", () => {
    expect(contentKey(["ab", "c"])).not.toBe(contentKey(["a", "bc"]));
  });
});
