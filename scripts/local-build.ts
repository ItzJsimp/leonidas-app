#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off - A build step with no Effect runtime.
// Builds apps/server/dist for a local slot. Stage-LocalRuntime.ps1 runs it in its build checkout.
// It builds the web and the server half at the same time, and keeps a half whose inputs did not change.
// The smoke test starts as soon as the server half is there. Design: docs/operations/local-build-speed.md
//   node scripts/local-build.ts [--slot=<dir>] [--smoke-runtime=<exe> --smoke-node-path=<dir> --smoke-node-options=<text>]
// --slot also copies the result there. The copy may finish before the smoke test, so publish it only after exit 0.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import * as NodeTimersPromises from "node:timers/promises";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";

import { resolveWebIconOverrides } from "./lib/brand-assets.ts";
import { contentKey } from "./lib/local-build-cache.ts";

export type Half = "web" | "server";
type State = { [H in Half]?: string | undefined };
const HALVES: ReadonlyArray<Half> = ["web", "server"];
const CACHE_DIR = "node_modules/.cache/leonidas";

// A key holds every tracked file except the folders below, so a new folder counts until someone lists it here.
// recordInputsPlugin writes down what each bundler read, and a half that read an ignored file is never reused.
const NEVER_BUILT =
  /^(\.agents|\.claude|\.codex|\.cursor|\.devcontainer|\.github|\.macroscope|\.vite-hooks|\.vscode|decisions|design|docs|handoff-docs|infra|logs|native|packaging|perf|project|raw|release-posts|services|tasks|apps\/(desktop|marketing|mobile))\//;
const IGNORED: Record<Half, RegExp> = {
  web: /^apps\/server\//,
  server: /^apps\/web\//,
};
// The build reads these from folders it does not bundle: dependency lists, licence texts and one version file.
// The root Vite config imports reactCompilerBailouts.ts.
const ALWAYS_READ =
  /(^|\/)(package\.json|LICENSE[^/]*|deviceToolVersions\.json|reactCompilerBailouts\.ts)$/;

export function isInput(half: Half, path: string): boolean {
  return ALWAYS_READ.test(path) || !(NEVER_BUILT.test(path) || IGNORED[half].test(path));
}

// Names a chat session sets. No build reads them, and a different chat must not cost a full build.
const SESSION_ENV = new Set([
  "LEONIDAS_CORE_SKILLS_PLUGIN_DIR",
  "LEONIDAS_SCRIBE_ENGINE_BIN",
  "NODE_PATH",
  "T3CODE_CLI_PATH",
  "T3CODE_HOME",
  "T3CODE_THREAD_ID",
]);
const BUILD_ENV = /^(APP_VERSION|CI|EXPO_|HOST$|LEONIDAS_|NODE_|PORT$|T3CODE_|VERCEL|VITE_)/;
const ENV_FILES = ["", "apps/web/"].flatMap((folder) =>
  [".env", ".env.local", ".env.production", ".env.production.local"].map((name) => folder + name),
);

/** The environment a build child gets: without the session names, so they cannot change its output. */
export function buildEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !SESSION_ENV.has(name)));
}

const execFile = NodeUtil.promisify(NodeChildProcess.execFile);

/** One key per half, or null when the checkout differs from its commit: git then cannot vouch for the files. */
export async function inputKeys(
  root: string,
  env: NodeJS.ProcessEnv,
): Promise<Record<Half, string> | null> {
  const git = async (...args: string[]) =>
    (await execFile("git", args, { cwd: root, maxBuffer: 64 * 1024 * 1024 })).stdout;
  const [tree, status] = await Promise.all([
    git("ls-tree", "-r", "-z", "HEAD"),
    git("status", "--porcelain", "-z"),
  ]);
  // The stager's own install marker.
  if (status.split("\0").some((line) => line !== "" && line !== "?? .install-ok")) return null;
  const entries = tree.split("\0").filter((line) => line !== "");
  const shared = [
    process.version,
    ...Object.entries(buildEnvironment(env))
      .filter(([name]) => BUILD_ENV.test(name))
      .map(([name, value]) => `${name}=${value}`)
      .sort(),
    ...ENV_FILES.map((name) => {
      const file = NodePath.join(root, name);
      return `${name}:${NodeFS.existsSync(file) ? NodeFS.readFileSync(file, "utf8") : ""}`;
    }),
  ];
  // Each entry is "<mode> blob <content hash>\t<path>".
  const key = (half: Half) =>
    contentKey([
      half,
      ...shared,
      ...entries.filter((entry) => isInput(half, entry.slice(entry.indexOf("\t") + 1))),
    ]);
  return { web: key("web"), server: key("server") };
}

/** A key plus the write time and size of the file it stands for. Without the file it matches nothing. */
function stamped(key: string, file: string): string | undefined {
  const stat = NodeFS.statSync(file, { bigint: true, throwIfNoEntry: false });
  return stat && `${key} ${stat.mtimeNs} ${stat.size}`;
}

/** Windows refuses to move a folder while a virus scanner holds one of its files, so try for 5 seconds. */
async function moveFolder(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await NodeFSP.rename(from, to);
    } catch (error) {
      if (attempt === 50) throw error;
      await NodeTimersPromises.setTimeout(100);
    }
  }
}

export interface LocalBuildInput {
  readonly root: string;
  readonly env: NodeJS.ProcessEnv;
  /** Builds one half: web into apps/web/dist, server into apps/server/dist (which it empties first). */
  readonly build: (half: Half) => Promise<void>;
  /** Tests the server in apps/server/dist. */
  readonly smoke?: () => Promise<void>;
  /** Copies one output folder into the new slot. For the server half it leaves out client. */
  readonly copyToSlot?: (half: Half, from: string) => Promise<void>;
  readonly log: (line: string) => void;
}

export async function localBuild(input: LocalBuildInput): Promise<void> {
  const { root, log } = input;
  const at = (path: string) => NodePath.join(root, path);
  const [webDist, client, bin] = [
    at("apps/web/dist"),
    at("apps/server/dist/client"),
    at("apps/server/dist/bin.mjs"),
  ];
  const [stateFile, parked, trash] = ["local-build.json", "client", "trash"].map((name) =>
    at(`${CACHE_DIR}/${name}`),
  ) as [string, string, string];
  await NodeFSP.mkdir(at(CACHE_DIR), { recursive: true });
  const writeState = (state: State) => NodeFSP.writeFile(stateFile, JSON.stringify(state));

  const keys = await inputKeys(root, input.env);
  let state: State = {};
  try {
    state = JSON.parse(await NodeFSP.readFile(stateFile, "utf8"));
  } catch {
    // No state or a half-written one: build both halves.
  }
  // The stamp of the output file catches any other tool that built into these folders since.
  const output: Record<Half, string> = { web: NodePath.join(client, "index.html"), server: bin };
  const isFresh = (half: Half) =>
    keys !== null && state[half] !== undefined && state[half] === stamped(keys[half], output[half]);
  const fresh: Record<Half, boolean> = { web: isFresh("web"), server: isFresh("server") };
  // Forget a half before its build starts, so a killed build is never reused.
  await writeState(Object.fromEntries(HALVES.filter((h) => fresh[h]).map((h) => [h, state[h]])));

  const timed = async (name: string, step: () => Promise<void>) => {
    const started = performance.now();
    await step();
    log(`${name} ${((performance.now() - started) / 1000).toFixed(1)}s`);
  };
  const copy = async (half: Half, from: string) => input.copyToSlot?.(half, from);
  const buildServer = async () => {
    // The bundler empties dist, and the web half lives in there.
    await NodeFSP.rm(parked, { recursive: true, force: true });
    const hasClient = NodeFS.existsSync(client);
    if (hasClient) await moveFolder(client, parked);
    // Copied now and not next to the smoke test, where 1,800 files slowed the server start by half a second.
    const copied = fresh.web ? copy("web", parked) : undefined;
    try {
      await timed("server build", () => input.build("server"));
    } finally {
      await copied?.catch(() => {});
      if (hasClient) {
        await NodeFSP.mkdir(NodePath.dirname(client), { recursive: true });
        await moveFolder(parked, client);
      }
    }
    await copied;
  };
  const buildWeb = async () => {
    await timed("web build", () => input.build("web"));
    for (const icon of resolveWebIconOverrides("production", "apps/web/dist")) {
      await NodeFSP.copyFile(at(icon.sourceRelativePath), at(icon.targetRelativePath));
    }
    await copy("web", webDist);
  };
  const results = await Promise.allSettled([
    fresh.web ? undefined : buildWeb(),
    (async () => {
      if (!fresh.server) await buildServer();
      // The copies only read, so they can run next to the smoke test. allSettled: no copy outlives a failure.
      const steps = await Promise.allSettled([
        input.smoke ? timed("smoke", input.smoke) : undefined,
        copy("server", NodePath.dirname(client)),
        fresh.web && fresh.server ? copy("web", client) : undefined,
      ]);
      for (const step of steps) if (step.status === "rejected") throw step.reason;
    })(),
    // The last build left its old client folder, because deleting it there would keep the owner waiting.
    NodeFSP.rm(trash, { recursive: true, force: true, maxRetries: 10 }),
  ]);
  for (const result of results) if (result.status === "rejected") throw result.reason;
  for (const half of HALVES) if (fresh[half]) log(`${half} reused`);

  if (!fresh.web) {
    // After the smoke test, because its server may hold the old files open.
    if (NodeFS.existsSync(client)) await moveFolder(client, trash);
    await moveFolder(webDist, client);
  }

  if (keys === null) return log("the checkout has changes, so the next build starts fresh");
  const next: State = {};
  for (const half of HALVES) {
    const read = fresh[half] ? [] : await readInputs(at(`${CACHE_DIR}/${half}-inputs.json`));
    const ignored = read?.find((path) => !isInput(half, path));
    if (read && ignored === undefined) next[half] = stamped(keys[half], output[half]);
    else log(`${half} is not reusable: ${ignored ?? "its input list"} is missing from the key`);
  }
  await writeState(next);
}

/** What recordInputsPlugin wrote, or null. */
async function readInputs(file: string): Promise<ReadonlyArray<string> | null> {
  try {
    return JSON.parse(await NodeFSP.readFile(file, "utf8")) as string[];
  } catch {
    return null;
  }
}

function run(
  command: string,
  args: ReadonlyArray<string>,
  options: { readonly cwd: string; readonly env: NodeJS.ProcessEnv },
  highestGoodCode = 0,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = NodeChildProcess.spawn(command, args, {
      ...options,
      stdio: ["ignore", "inherit", "inherit"],
      windowsHide: true,
    });
    child.once("error", reject);
    child.once("exit", (code) =>
      code !== null && code <= highestGoodCode
        ? resolve()
        : reject(new Error(`${args.slice(0, 2).join(" ")} exited ${code}`)),
    );
  });
}

async function main() {
  const root = NodePath.dirname(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)));
  const { values } = NodeUtil.parseArgs({
    options: {
      slot: { type: "string" },
      "smoke-runtime": { type: "string" },
      "smoke-node-path": { type: "string" },
      "smoke-node-options": { type: "string" },
    },
  });
  const log = (line: string) => console.log(`[local-build] ${line}`);
  const env = buildEnvironment(NodeProcess.env);
  const vp = NodePath.join(root, "node_modules/vite-plus/bin/vp");
  const { slot, "smoke-runtime": runtime } = values;
  await localBuild({
    root,
    env: NodeProcess.env,
    log,
    build: async (half) => {
      const inputs = NodePath.join(root, CACHE_DIR, `${half}-inputs.json`);
      const attempt = async () => {
        await NodeFSP.rm(inputs, { force: true });
        await run(NodeProcess.execPath, [vp, half === "web" ? "build" : "pack"], {
          cwd: NodePath.join(root, "apps", half),
          env: { ...env, LEONIDAS_LOCAL_BUILD_INPUTS: inputs },
        });
      };
      // A busy computer can fail a build that passes a moment later. The smoke test gets no second try.
      await attempt().catch((error: unknown) => {
        log(`${half} try 1 failed: ${String(error)}`);
        return attempt();
      });
    },
    ...(slot
      ? {
          // Robocopy copies many files at once. Its exit codes below 8 mean success.
          copyToSlot: (half, from) => {
            const to = NodePath.join(slot, "apps/server/dist", half === "web" ? "client" : "");
            const only = half === "web" ? [] : ["/XD", NodePath.join(from, "client")];
            const quiet = ["/NFL", "/NDL", "/NJH", "/NJS", "/NP"];
            const flags = ["/E", "/MT:16", "/R:3", "/W:1", ...quiet, ...only];
            return run("robocopy", [from, to, ...flags], { cwd: root, env }, 7);
          },
        }
      : {}),
    ...(runtime
      ? {
          smoke: () =>
            run(
              NodeProcess.execPath,
              ["scripts/smoke.mjs", "--runtime", runtime, "--entry", "apps/server/dist/bin.mjs"],
              {
                cwd: root,
                env: {
                  ...NodeProcess.env,
                  NODE_PATH: values["smoke-node-path"],
                  NODE_OPTIONS: values["smoke-node-options"],
                },
              },
            ),
        }
      : {}),
  });
}

if (import.meta.main) await main();
