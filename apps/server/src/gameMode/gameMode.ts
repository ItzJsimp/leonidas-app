// @effect-diagnostics nodeBuiltinImport:off globalDate:off - a plain async runner that shells out to the Game Mode control script and keeps a short cache.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { GameModeAction, GameModeStatus } from "@t3tools/contracts";

import { CONTROL_SCRIPT, WATCHER_SCRIPT } from "./scripts.ts";

const SCRIPTS: Record<string, string> = {
  "Set-GameMode.ps1": CONTROL_SCRIPT,
  "Invoke-GameMode.ps1": WATCHER_SCRIPT,
};

/** The per-user folder the server writes the Game Mode scripts and state to. No AIOS needed. */
const defaultGameModeDir = (): string =>
  NodePath.join(
    process.env.LOCALAPPDATA ?? NodePath.join(NodeOS.homedir(), "AppData", "Local"),
    "Leonidas",
    "GameMode",
  );

/** Writes each shipped script that is missing or changed, and returns the control script path. */
export async function installGameModeScripts(dir: string): Promise<string> {
  await NodeFSP.mkdir(dir, { recursive: true });
  for (const [name, body] of Object.entries(SCRIPTS)) {
    const file = NodePath.join(dir, name);
    const old = await NodeFSP.readFile(file, "utf8").catch(() => null);
    // A changed watcher file makes the running watcher restore everything and exit.
    if (old !== body) await NodeFSP.writeFile(file, body, "utf8");
  }
  return NodePath.join(dir, "Set-GameMode.ps1");
}

const ACTION_ARG: Record<GameModeAction | "status" | "start", string> = {
  on: "On",
  off: "Off",
  auto: "Auto",
  soft: "Soft",
  strict: "Strict",
  vddOff: "VddOff",
  vddOn: "VddOn",
  status: "Status",
  start: "Start",
};

type Run = (action: string) => Promise<string>;

const execPowerShell = (exe: string, script: string, action: string) =>
  new Promise<string>((resolve, reject) => {
    NodeChildProcess.execFile(
      exe,
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        script,
        "-Action",
        action,
      ],
      { timeout: 30_000, windowsHide: true },
      (error, stdout, stderr) =>
        error
          ? reject(Object.assign(new Error(stderr.trim() || error.message), { code: error.code }))
          : resolve(stdout),
    );
  });

/** Runs the control script from `dir`. Uses `pwsh`, or Windows PowerShell when `pwsh` is missing. */
export function makeScriptRun(dir: string): Run {
  return async (action) => {
    // Checked on every run: a script changed on disk is written back before it runs.
    const file = await installGameModeScripts(dir);
    try {
      return await execPowerShell("pwsh", file, action);
    } catch (error) {
      if ((error as { code?: unknown }).code !== "ENOENT") throw error;
      return execPowerShell("powershell", file, action);
    }
  };
}

const UNKNOWN: Omit<GameModeStatus, "error"> = {
  mode: "auto",
  level: "soft",
  watcher: false,
  throttled: 0,
  virtualDisplay: "none",
  active: false,
  game: null,
  gameSource: null,
  forcedUntil: null,
  gameThreads: null,
  agentThreads: null,
  gpu: null,
};

/** The control script prints one JSON line last. Anything before it is ignored. */
export function parseStatus(stdout: string): GameModeStatus {
  const line = stdout.trim().split(/\r?\n/).at(-1) ?? "";
  const value = JSON.parse(line) as Partial<Omit<GameModeStatus, "gameSource">> &
    Pick<GameModeStatus, "mode" | "watcher" | "throttled" | "virtualDisplay"> & {
      readonly why?: string | null;
    };
  return {
    mode: value.mode,
    // Scripts older than the levels print no level, and they only had the soft behavior.
    level: value.level ?? "soft",
    watcher: value.watcher,
    throttled: value.throttled,
    virtualDisplay: value.virtualDisplay,
    // Scripts older than game detection print no `active`: only a forced `on` held work back.
    active: value.active ?? value.mode === "on",
    game: value.game ?? null,
    gameSource: value.why ?? null,
    forcedUntil: value.forcedUntil ?? null,
    gameThreads: value.gameThreads ?? null,
    agentThreads: value.agentThreads ?? null,
    gpu: value.gpu ?? null,
    error: null,
  };
}

/**
 * Reads and changes Game Mode through the shipped control script. A status read starts a
 * PowerShell process, so reads inside `ttlMs` share one answer. An action clears that answer, and
 * its own answer is not held: the watcher reacts to the new mode a moment later.
 * A read that finds no watcher (and mode not `off`) starts one, so detection runs for every user.
 */
export function makeGameModeRunner(run: Run = makeScriptRun(defaultGameModeDir()), ttlMs = 5_000) {
  let held: { at: number; value: GameModeStatus } | undefined;
  let lastStart = 0;
  let acting: Promise<GameModeStatus> | undefined;
  let lastAct: Promise<GameModeStatus> | undefined;

  const call = async (action: GameModeAction | "status" | "start"): Promise<GameModeStatus> => {
    // oxlint-disable-next-line t3code/no-global-process-runtime -- a plain async runner outside any Effect runtime.
    if (process.platform !== "win32") {
      return { ...UNKNOWN, error: "Game Mode runs on Windows only." };
    }
    try {
      let value = parseStatus(await run(ACTION_ARG[action]));
      // A failed start waits 60 s before the next try, so polls do not spawn a start each time.
      if (
        action === "status" &&
        !value.watcher &&
        value.mode !== "off" &&
        Date.now() - lastStart > 60_000
      ) {
        lastStart = Date.now();
        value = parseStatus(await run(ACTION_ARG.start));
      }
      return value;
    } catch (error) {
      return { ...UNKNOWN, error: error instanceof Error ? error.message : String(error) };
    }
  };

  return {
    status: async (): Promise<GameModeStatus> => {
      if (acting) return acting;
      if (held && Date.now() - held.at < ttlMs) return held.value;
      const before = lastAct;
      const value = await call("status");
      // An action ran during this read, so the answer can show the state before it.
      if (lastAct !== before) return lastAct!;
      // An error is not held, so the next read retries at once.
      held = value.error === null ? { at: Date.now(), value } : undefined;
      return value;
    },
    act: (action: GameModeAction): Promise<GameModeStatus> => {
      held = undefined;
      const run = call(action).finally(() => {
        if (acting === run) acting = undefined;
      });
      acting = lastAct = run;
      return run;
    },
  };
}

const runner = makeGameModeRunner();
export const readGameModeStatus = runner.status;
export const runGameModeAction = runner.act;
