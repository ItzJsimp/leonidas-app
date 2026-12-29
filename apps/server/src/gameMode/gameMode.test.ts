// @effect-diagnostics nodeBuiltinImport:off - the test writes the shipped scripts to a temp folder.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it, vi } from "@effect/vitest";

import {
  installGameModeScripts,
  makeGameModeRunner,
  makeScriptRun,
  parseStatus,
} from "./gameMode.ts";
import { CONTROL_SCRIPT, WATCHER_SCRIPT } from "./scripts.ts";

// oxlint-disable-next-line t3code/no-global-process-runtime -- the skip decision needs the real host platform, outside any Effect runtime.
const WINDOWS = process.platform === "win32";

const LINE = '{"mode":"on","watcher":true,"throttled":12,"virtualDisplay":"off"}';

describe("Game Mode runner", () => {
  it("reads the last JSON line and ignores earlier output", () => {
    expect(parseStatus(`noise\r\n${LINE}\r\n`)).toEqual({
      mode: "on",
      level: "soft",
      watcher: true,
      throttled: 12,
      virtualDisplay: "off",
      active: true,
      game: null,
      gameSource: null,
      forcedUntil: null,
      gameThreads: null,
      agentThreads: null,
      gpu: null,
      error: null,
    });
  });

  it("reads the core split, the GPU and a PC without a virtual display", () => {
    const line =
      '{"mode":"auto","level":"soft","watcher":true,"throttled":9,"virtualDisplay":"none","active":true,"game":"ROB RUN","why":"name","forcedUntil":null,"gameThreads":8,"agentThreads":16,"gpu":"NVIDIA GeForce RTX 4070"}';
    expect(parseStatus(line)).toMatchObject({
      virtualDisplay: "none",
      gameThreads: 8,
      agentThreads: 16,
      gpu: "NVIDIA GeForce RTX 4070",
    });
  });

  it("ships ASCII scripts that name no AIOS folder", () => {
    for (const script of [CONTROL_SCRIPT, WATCHER_SCRIPT]) {
      expect([...script].every((c) => c.charCodeAt(0) < 128)).toBe(true);
      expect(script).not.toContain("Leonidas AIOS");
      expect(script).not.toContain("0xFF0000");
    }
  });

  it("works with no AIOS folder and no LEONIDAS_AIOS_ROOT", async () => {
    const saved = process.env.LEONIDAS_AIOS_ROOT;
    delete process.env.LEONIDAS_AIOS_ROOT;
    const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "game-mode-"));
    try {
      const control = await installGameModeScripts(dir);
      expect(control).toBe(NodePath.join(dir, "Set-GameMode.ps1"));
      expect(await NodeFSP.readFile(NodePath.join(dir, "Invoke-GameMode.ps1"), "utf8")).toBe(
        WATCHER_SCRIPT,
      );
      if (WINDOWS) {
        // Status only reads: it starts no watcher, so this is safe on a real PC.
        const status = parseStatus(await makeScriptRun(dir)("Status"));
        expect(status).toMatchObject({ mode: "auto", level: "soft", throttled: 0, error: null });
      }
    } finally {
      if (saved !== undefined) process.env.LEONIDAS_AIOS_ROOT = saved;
      await NodeFSP.rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it.skipIf(!WINDOWS)("starts the watcher when a read finds none", async () => {
    const seen: string[] = [];
    const runner = makeGameModeRunner(async (action) => {
      seen.push(action);
      return action === "Start" ? LINE : LINE.replace('"watcher":true', '"watcher":false');
    });
    expect((await runner.status()).watcher).toBe(true);
    expect(seen).toEqual(["Status", "Start"]);
    const off = makeGameModeRunner(async (action) => {
      seen.push(action);
      return '{"mode":"off","watcher":false,"throttled":0,"virtualDisplay":"none"}';
    });
    await off.status();
    expect(seen).toEqual(["Status", "Start", "Status"]);
    // A start that leaves no watcher is not retried on the next read.
    const stuck = makeGameModeRunner(async (action) => {
      seen.push(action);
      return LINE.replace('"watcher":true', '"watcher":false');
    }, 0);
    await stuck.status();
    await stuck.status();
    expect(seen.slice(3)).toEqual(["Status", "Start", "Status"]);
  });

  it.skipIf(!WINDOWS)(
    "passes the watcher self-test: core split on fixed layouts, throttle and restore",
    async () => {
      const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "game-mode-"));
      try {
        await installGameModeScripts(dir);
        const watcher = NodePath.join(dir, "Invoke-GameMode.ps1");
        const out = await new Promise<string>((resolve) =>
          NodeChildProcess.execFile(
            "pwsh",
            ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", watcher, "-SelfTest"],
            { timeout: 60_000, windowsHide: true },
            (_error, stdout) => resolve(stdout),
          ),
        );
        expect(out).toContain("SELFTEST PASS");
      } finally {
        await NodeFSP.rm(dir, { recursive: true, force: true });
      }
    },
    90_000,
  );

  it("reads the detected game and the end of a forced on", () => {
    const auto =
      '{"mode":"auto","level":"soft","watcher":true,"throttled":4,"virtualDisplay":"on","active":true,"game":"cs2","why":"name","forcedUntil":null}';
    expect(parseStatus(auto)).toMatchObject({ active: true, game: "cs2", gameSource: "name" });
    const idle = auto.replace(
      '"active":true,"game":"cs2","why":"name"',
      '"active":false,"game":null,"why":null',
    );
    expect(parseStatus(idle)).toMatchObject({ active: false, game: null, gameSource: null });
    const forced =
      '{"mode":"on","watcher":true,"throttled":1,"virtualDisplay":"on","active":true,"forcedUntil":"2026-11-25T19:19:00.0000000-07:00"}';
    expect(parseStatus(forced).forcedUntil).toBe("2026-11-25T19:19:00.0000000-07:00");
  });

  it("reads the level, and treats a script without one as soft", () => {
    const strict =
      '{"mode":"auto","level":"strict","watcher":true,"throttled":3,"virtualDisplay":"on"}';
    expect(parseStatus(strict).level).toBe("strict");
    expect(parseStatus(LINE).level).toBe("soft");
  });

  it.skipIf(!WINDOWS)("maps the level actions to the script", async () => {
    const seen: string[] = [];
    const runner = makeGameModeRunner(async (action) => {
      seen.push(action);
      return LINE;
    });
    await runner.act("strict");
    await runner.act("soft");
    expect(seen).toEqual(["Strict", "Soft"]);
  });

  it.skipIf(!WINDOWS)("passes the action name to the script and holds a read for ttl", async () => {
    const seen: string[] = [];
    const runner = makeGameModeRunner(async (action) => {
      seen.push(action);
      return LINE;
    }, 60_000);
    await runner.status();
    await runner.status();
    expect(seen).toEqual(["Status"]);
    const after = await runner.act("vddOff");
    expect(seen).toEqual(["Status", "VddOff"]);
    expect(after.virtualDisplay).toBe("off");
  });

  it.skipIf(!WINDOWS)("never shows a read from before an action", async () => {
    const off = LINE.replace(/"mode":"\w+"/, '"mode":"off"');
    let state = LINE;
    let finishRead = () => {};
    let slow = true;
    const runner = makeGameModeRunner(async (action) => {
      const seen = state;
      if (action === "Status" && slow) {
        slow = false;
        await new Promise<void>((resolve) => (finishRead = resolve));
      }
      if (action === "Off") state = off;
      return action === "Off" ? off : seen;
    }, 60_000);
    const early = runner.status();
    await vi.waitFor(() => expect(slow).toBe(false));
    await runner.act("off");
    finishRead();
    expect((await early).mode).toBe("off");
    expect((await runner.status()).mode).toBe("off");
  });

  it.skipIf(!WINDOWS)("reads again after an action, since the watcher reacts later", async () => {
    let active = false;
    const runner = makeGameModeRunner(
      async () => LINE.replace(/}\s*$/, `,"active":${active}}`),
      60_000,
    );
    await runner.act("on");
    active = true;
    expect((await runner.status()).active).toBe(true);
  });

  it.skipIf(!WINDOWS)("reports a script failure as error and does not hold it", async () => {
    let calls = 0;
    const runner = makeGameModeRunner(async () => {
      calls += 1;
      throw new Error("task not found");
    }, 60_000);
    expect((await runner.status()).error).toBe("task not found");
    await runner.status();
    expect(calls).toBe(2);
  });
});
