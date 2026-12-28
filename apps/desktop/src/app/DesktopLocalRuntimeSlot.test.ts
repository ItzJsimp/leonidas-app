// @effect-diagnostics nodeBuiltinImport:off -- The test builds a temporary slot folder with sync Node calls.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";

import {
  applyLocalRuntimeWeb,
  isWebOnlyLocalUpdate,
  markLocalAppStarting,
  readLocalBuild,
  readRunningShellSha,
  removeLocalChangeFile,
  resolveLaunchExe,
  takeLocalAppHandover,
  readWebAppliedSha,
  resolveLocalRuntimeSlotSha,
  resolveLocalRuntimeUpdate,
  shouldRelaunchAfterRollback,
} from "./DesktopLocalRuntimeSlot.ts";

const base = {
  isPackaged: true,
  platform: "win32" as const,
  appVersion: "1.2.3",
  enabled: true,
  slotJson: JSON.stringify({ sha: "abc", builtAt: "x", appVersion: "1.2.3", healthy: true }),
};

describe("resolveLocalRuntimeSlotSha", () => {
  it("uses a valid slot", () => expect(resolveLocalRuntimeSlotSha(base)).toBe("abc"));
  it("is off without the enabled marker", () =>
    expect(resolveLocalRuntimeSlotSha({ ...base, enabled: false })).toBeNull());
  it("ignores a slot built for another app version", () =>
    expect(
      resolveLocalRuntimeSlotSha({
        ...base,
        slotJson: JSON.stringify({ sha: "abc", appVersion: "9.9.9" }),
      }),
    ).toBeNull());
  it("ignores a slot built for another desktop app", () => {
    const slotJson = JSON.stringify({ sha: "abc", appVersion: "1.2.3", shellSha: "app1" });
    expect(resolveLocalRuntimeSlotSha({ ...base, slotJson })).toBeNull();
    expect(resolveLocalRuntimeSlotSha({ ...base, slotJson, shellSha: "app1" })).toBe("abc");
  });
  it("ignores an unhealthy slot", () =>
    expect(
      resolveLocalRuntimeSlotSha({
        ...base,
        slotJson: JSON.stringify({ sha: "abc", appVersion: "1.2.3", healthy: false }),
      }),
    ).toBeNull());
  it("ignores missing or bad slot.json, dev builds and other platforms", () => {
    expect(resolveLocalRuntimeSlotSha({ ...base, slotJson: null })).toBeNull();
    expect(resolveLocalRuntimeSlotSha({ ...base, slotJson: "{" })).toBeNull();
    expect(resolveLocalRuntimeSlotSha({ ...base, isPackaged: false })).toBeNull();
    expect(resolveLocalRuntimeSlotSha({ ...base, platform: "linux" })).toBeNull();
  });
});

describe("resolveLocalRuntimeUpdate", () => {
  const slot = (o: object = {}) =>
    JSON.stringify({ sha: "new1", appVersion: "1.0.0", healthy: true, ...o });
  const ready = JSON.stringify({ sha: "new1", at: "now" });
  const base = { runningSha: "old0", appVersion: "1.0.0", readyJson: ready, slotJson: slot() };

  it("offers a new healthy sha", () => {
    expect(resolveLocalRuntimeUpdate(base)).toBe("new1");
    expect(resolveLocalRuntimeUpdate({ ...base, runningSha: null })).toBe("new1");
  });
  it("offers nothing without a marker, for the running sha, or a bad slot", () => {
    expect(resolveLocalRuntimeUpdate({ ...base, readyJson: null })).toBeNull();
    expect(resolveLocalRuntimeUpdate({ ...base, runningSha: "new1" })).toBeNull();
    expect(resolveLocalRuntimeUpdate({ ...base, slotJson: slot({ healthy: false }) })).toBeNull();
    expect(
      resolveLocalRuntimeUpdate({ ...base, slotJson: slot({ appVersion: "0.9" }) }),
    ).toBeNull();
    expect(resolveLocalRuntimeUpdate({ ...base, slotJson: slot({ sha: "other" }) })).toBeNull();
  });
});

describe("shouldRelaunchAfterRollback", () => {
  it("relaunches only when the running slot was marked unhealthy", () => {
    expect(shouldRelaunchAfterRollback("abc", JSON.stringify({ healthy: false }))).toBe(true);
    expect(shouldRelaunchAfterRollback("abc", JSON.stringify({ healthy: true }))).toBe(false);
    expect(shouldRelaunchAfterRollback(null, JSON.stringify({ healthy: false }))).toBe(false);
  });
});

describe("web-only local updates", () => {
  const hash = (h?: string) => JSON.stringify({ sha: "x", ...(h ? { serverHash: h } : {}) });
  it("is web-only only when both slots hold the same server bundle", () => {
    expect(isWebOnlyLocalUpdate(hash("a"), hash("a"))).toBe(true);
    expect(isWebOnlyLocalUpdate(hash("a"), hash("b"))).toBe(false);
    expect(isWebOnlyLocalUpdate(hash(), hash())).toBe(false);
    expect(isWebOnlyLocalUpdate(null, hash("a"))).toBe(false);
  });

  it("copies the staged web files into the running slot and records the sha", () => {
    const state = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "web-only-"));
    const client = (sha: string) =>
      NodePath.join(state, "local-runtime", "slots", sha, "apps", "server", "dist", "client");
    NodeFS.mkdirSync(NodePath.join(client("old"), "assets"), { recursive: true });
    NodeFS.mkdirSync(NodePath.join(client("new"), "assets"), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(client("old"), "index.html"), "old");
    NodeFS.writeFileSync(NodePath.join(client("new"), "index.html"), "new");
    NodeFS.writeFileSync(NodePath.join(client("new"), "assets", "a.js"), "js");
    expect(readWebAppliedSha(state, "old")).toBeNull();
    expect(applyLocalRuntimeWeb(state, "old", "new")).toBe(true);
    expect(NodeFS.readFileSync(NodePath.join(client("old"), "index.html"), "utf8")).toBe("new");
    expect(NodeFS.readFileSync(NodePath.join(client("old"), "assets", "a.js"), "utf8")).toBe("js");
    expect(readWebAppliedSha(state, "old")).toBe("new");
    expect(applyLocalRuntimeWeb(state, "old", "missing")).toBe(false);
    NodeFS.rmSync(state, { recursive: true, force: true });
  });
});

describe("local app", () => {
  const sha = "a".repeat(40);
  const setup = () => {
    const state = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "local-app-"));
    const root = NodePath.join(state, "local-runtime");
    const exe = NodePath.join(root, "apps", sha, "Leonidas Code.exe");
    NodeFS.mkdirSync(NodePath.dirname(exe), { recursive: true });
    NodeFS.writeFileSync(exe, "");
    NodeFS.writeFileSync(NodePath.join(root, "enabled"), "");
    NodeFS.writeFileSync(
      NodePath.join(root, "app.json"),
      JSON.stringify({ sha, appVersion: "1.0.0", healthy: true, installedExe: "installed.exe" }),
    );
    return { state, exe };
  };

  it("hands over to a local app of the same version only", () => {
    const { state, exe } = setup();
    expect(takeLocalAppHandover(state, "1.0.0", "installed.exe")).toBe(exe);
    expect(takeLocalAppHandover(state, "1.0.1", "installed.exe")).toBeNull();
    expect(takeLocalAppHandover(state, "1.0.0", exe)).toBeNull();
    expect(readRunningShellSha(state, exe)).toBe(sha);
    expect(readRunningShellSha(state, "installed.exe")).toBeNull();
    NodeFS.rmSync(state, { recursive: true, force: true });
  });

  /** The installed app of `version`: only the parts of app.asar that hold package.json. */
  const install = (state: string, version: string) => {
    const installedExe = NodePath.join(state, "install", "Leonidas Code.exe");
    const body = Buffer.from(JSON.stringify({ version }));
    const index = Buffer.from(
      JSON.stringify({ files: { "package.json": { offset: "0", size: body.length } } }),
    );
    const head = Buffer.alloc(16);
    head.writeUInt32LE(index.length + 8, 4);
    head.writeUInt32LE(index.length, 12);
    NodeFS.mkdirSync(NodePath.join(state, "install", "resources"), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(state, "install", "resources", "app.asar"),
      Buffer.concat([head, index, body]),
    );
    const file = NodePath.join(state, "local-runtime", "app.json");
    const app = JSON.parse(NodeFS.readFileSync(file, "utf8")) as Record<string, unknown>;
    NodeFS.writeFileSync(file, JSON.stringify({ ...app, installedExe }));
    return installedExe;
  };

  // The installer reopens the Start menu shortcut, which Electron points at a local app.
  it("sends a local app that an official update passed back to the installed app", () => {
    const { state, exe } = setup();
    const installedExe = install(state, "1.0.1");
    expect(takeLocalAppHandover(state, "1.0.0", exe)).toBe(installedExe);
    expect(takeLocalAppHandover(state, "1.0.1", installedExe)).toBeNull();
    install(state, "1.0.0");
    expect(takeLocalAppHandover(state, "1.0.0", exe)).toBeNull();
    NodeFS.rmSync(state, { recursive: true, force: true });
  });

  it("moves an older local app to the newest one", () => {
    const { state, exe } = setup();
    install(state, "1.0.0");
    const older = NodePath.join(
      state,
      "local-runtime",
      "apps",
      "b".repeat(40),
      "Leonidas Code.exe",
    );
    expect(takeLocalAppHandover(state, "1.0.0", older)).toBe(exe);
    NodeFS.rmSync(state, { recursive: true, force: true });
  });

  it("drops a local app whose last start never finished, and goes back to the installed app", () => {
    const { state, exe } = setup();
    markLocalAppStarting(state, true);
    markLocalAppStarting(state, false);
    expect(takeLocalAppHandover(state, "1.0.0", "installed.exe")).toBe(exe);
    markLocalAppStarting(state, true);
    expect(takeLocalAppHandover(state, "1.0.0", "installed.exe")).toBeNull();
    expect(takeLocalAppHandover(state, "1.0.0", "installed.exe")).toBeNull();
    expect(resolveLaunchExe(state, "1.0.0", exe)).toBe("installed.exe");
    NodeFS.rmSync(state, { recursive: true, force: true });
  });
});

describe("readLocalBuild", () => {
  it("marks new notes, live changes and failures, and removes a change", () => {
    const state = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "local-build-"));
    const root = NodePath.join(state, "local-runtime");
    const write = (file: string, value: unknown) => {
      NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, file)), { recursive: true });
      NodeFS.writeFileSync(NodePath.join(root, file), JSON.stringify(value));
    };
    const one = { id: "one:s1", note: "Added one" };
    const two = { id: "two:s2", note: "Added two" };
    write("slots/old/slot.json", { changes: [one] });
    write("slots/new/slot.json", { changes: [one, two] });
    const change = (id: string, sha: string, status: string) =>
      write(`changes/${id}.json`, { id, sha, status, notes: ["n"], approvedAt: sha, error: "why" });
    change("two", "s2", "landing");
    change("one", "s1", "not_landed");
    change("odd", "s3", "unknown");

    const build = () =>
      readLocalBuild({ stateDir: state, runningSha: "old", readySha: "new", applies: "restart" });
    expect(build().state).toBe("ready");
    expect(build().notes.map((note) => note.isNew)).toEqual([false, true]);
    expect(build().changes.map(({ id, live }) => [id, live])).toEqual([
      ["one", true],
      ["two", false],
    ]);
    write("status.json", { state: "failed", message: "build failed: x" });
    expect(build()).toMatchObject({ state: "failed", message: "build failed: x" });

    expect(removeLocalChangeFile(state, "two")).toBe(false);
    expect(removeLocalChangeFile(state, "../one")).toBe(false);
    expect(removeLocalChangeFile(state, "one")).toBe(true);
    expect(build().changes.map(({ id }) => id)).toEqual(["two"]);
    NodeFS.rmSync(state, { recursive: true, force: true });
  });
});
