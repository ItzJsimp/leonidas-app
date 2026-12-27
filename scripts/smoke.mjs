#!/usr/bin/env node
// Boot smoke gate: start the server on a fresh home, wait for the readiness
// endpoint, send one live orchestration command (`project add`), and fail on a
// hang, then stop it and start it again on the same home. Catches the 0.62.0 class of bug: a layer
// change in server.ts left the command gate closed, so the port bound but every request hung with
// no error. The second start catches data the build saves but cannot read back.
//   node scripts/smoke.mjs                    run the server from source
//   node scripts/smoke.mjs --entry <bin>      run a built entry (apps/server/dist/bin.mjs)
//   node scripts/smoke.mjs --first-run        boot as a new user: no AIOS, no AI sign-ins, empty profile
//   node scripts/smoke.mjs --runtime <Leonidas.exe> --entry <server.asar>/apps/server/dist/bin.mjs
//                                             run a packaged server with the app's Electron as Node
// Exit 0 = pass, 1 = fail. Prints one line per step with its time in ms.
// The server always gets a fresh temp home, so it never touches ~/.t3/userdata.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeProcess from "node:process";
const { existsSync, mkdirSync, mkdtempSync, rmSync } = NodeFS;
const { createServer } = NodeNet;
const { tmpdir } = NodeOS;
const { join, resolve } = NodePath;
const { spawn, spawnSync } = NodeChildProcess;

const repoRoot = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const argv = NodeProcess.argv.slice(2);
const flag = (name) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
};
const entry = resolve(flag("--entry") ?? join(repoRoot, "apps/server/src/bin.ts"));
const runtime = flag("--runtime") ? resolve(flag("--runtime")) : NodeProcess.execPath;
const BOOT_DEADLINE_MS = 90_000;
const PROBE_TIMEOUT_MS = 5_000;
const COMMAND_TIMEOUT_MS = 30_000;
const started = Date.now();
const home = mkdtempSync(join(tmpdir(), "leonidas-smoke-"));
const workspace = join(home, "workspace");
mkdirSync(workspace);
let server;
let serverLog = "";

const step = (name, ms) => console.log(`[smoke] ${name} (${ms} ms)`);

function freePort() {
  return new Promise((res, rej) => {
    const probe = createServer();
    probe.once("error", rej);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => res(port));
    });
  });
}

function fail(reason) {
  console.error(`[smoke] FAIL: ${reason}`);
  if (serverLog) console.error(`[smoke] last server output:\n${serverLog.slice(-2_000)}`);
  cleanup();
  NodeProcess.exit(1);
}

function stopServer() {
  // Kill only the PID captured at spawn, with its child tree.
  if (server?.pid && server.exitCode === null) {
    if (NodeProcess.platform === "win32") {
      spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      server.kill("SIGKILL");
    }
  }
}

/** Stops the server and waits until Windows released its files. */
async function serverGone() {
  stopServer();
  if (server.exitCode !== null || server.signalCode !== null) return;
  await new Promise((res) => {
    // Cleared on exit: a pending timer kept this script alive for 7 seconds after its PASS line.
    const giveUp = setTimeout(res, 10_000);
    server.once("exit", () => {
      clearTimeout(giveUp);
      res();
    });
  });
}

function cleanup() {
  stopServer();
  try {
    // The temp home holds no links; retries cover file locks released after the kill.
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {}
}

const env = {
  ...NodeProcess.env,
  T3CODE_HOME: home,
  T3CODE_NO_BROWSER: "1",
  ELECTRON_RUN_AS_NODE: "1",
};
if (argv.includes("--first-run")) {
  // Same isolation as scripts/dev-isolated.ps1 -FirstRun: the server must not find a parent AIOS
  // or the real sign-ins, so a pass means a new user can start it. See .agents/rules/every-user.md.
  const userHome = join(home, "user");
  mkdirSync(userHome);
  Object.assign(env, {
    T3CODE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD: "false",
    USERPROFILE: userHome,
    HOME: userHome,
    CLAUDE_CONFIG_DIR: join(userHome, ".claude"),
    CODEX_HOME: join(userHome, ".codex"),
  });
  delete env.LEONIDAS_AIOS_ROOT;
  delete env.AIOS_ROOT;
}

async function waitReady(origin, since = started) {
  const deadline = since + BOOT_DEADLINE_MS;
  let last = "no response";
  while (Date.now() < deadline) {
    if (server.exitCode !== null) fail(`server exited with code ${server.exitCode} before ready`);
    try {
      const res = await fetch(`${origin}/.well-known/t3/environment`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (res.status === 200) return;
      last = `HTTP ${res.status}`;
    } catch (error) {
      // A timeout on an open port is the 0.62.0 hang: the server accepted the
      // connection but never answered.
      last = error?.name === "TimeoutError" ? "request hung (port open, no answer)" : "refused";
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  fail(`readiness endpoint never returned 200 in ${BOOT_DEADLINE_MS} ms: ${last}`);
}

function runCommand(args) {
  return new Promise((res) => {
    const child = spawn(runtime, [entry, ...args], { cwd: repoRoot, env });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      res({ code: "timeout", out });
    }, COMMAND_TIMEOUT_MS);
    child.on("exit", (code) => {
      clearTimeout(timer);
      res({ code, out });
    });
  });
}

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const keepLog = (d) => (serverLog = (serverLog + d).slice(-8_000));
function startServer() {
  server = spawn(
    runtime,
    [entry, "--base-dir", home, "--host", "127.0.0.1", "--port", String(port), "--no-browser"],
    { cwd: repoRoot, env },
  );
  server.stdout.on("data", keepLog);
  server.stderr.on("data", keepLog);
}
startServer();
NodeProcess.default.on("SIGINT", () => fail("interrupted"));

await waitReady(origin);
step(`server ready on ${origin}`, Date.now() - started);

const commandStart = Date.now();
const result = await runCommand(["project", "add", workspace, "--base-dir", home]);
if (result.code === "timeout") fail(`orchestration command hung for ${COMMAND_TIMEOUT_MS} ms`);
if (result.code !== 0) fail(`orchestration command exited ${result.code}: ${result.out.trim()}`);
// The CLI deletes server-runtime.json when it cannot reach the live server and
// then writes offline. The file still being there proves the command went live.
if (!existsSync(join(home, "userdata", "server-runtime.json")))
  fail("orchestration command fell back to offline mode: the live server did not answer");
step(
  `orchestration command dispatched: ${result.out.trim().split(/\r?\n/).pop()}`,
  Date.now() - commandStart,
);

// Second boot on the same home. The first boot saved a project, so this boot has to read saved
// data back. A build that can save data it cannot read leaves the app unable to open for every
// user who updates: the server exits at startup and the window never appears.
await serverGone();
serverLog = "";
const restartStart = Date.now();
startServer();
await waitReady(origin, restartStart);
step("server restarted on the saved data and ready", Date.now() - restartStart);

await serverGone();
cleanup();
console.log(`[smoke] PASS (${Date.now() - started} ms total)`);
