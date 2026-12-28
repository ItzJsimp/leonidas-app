// @effect-diagnostics nodeBuiltinImport:off -- The desktop environment is built synchronously at startup, so the slot files are read with sync Node calls.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import type { DesktopLocalBuild } from "@t3tools/contracts";

// Opt-in staged backend (hot apply). The stager writes the slot; this file only reads it.
export interface LocalRuntimeSlotInput {
  readonly isPackaged: boolean;
  readonly platform: NodeJS.Platform;
  readonly appVersion: string;
  readonly enabled: boolean;
  readonly slotJson: string | null;
  /** The local app this process runs from, or null for the installed app. A slot fits one of them only. */
  readonly shellSha?: string | null;
}

export function resolveLocalRuntimeSlotSha(input: LocalRuntimeSlotInput): string | null {
  if (!input.isPackaged || input.platform !== "win32" || !input.enabled) return null;
  try {
    const slot = JSON.parse(input.slotJson ?? "") as {
      sha?: unknown;
      appVersion?: unknown;
      healthy?: unknown;
      shellSha?: unknown;
    };
    return typeof slot.sha === "string" &&
      slot.appVersion === input.appVersion &&
      slot.healthy !== false &&
      (slot.shellSha ?? null) === (input.shellSha ?? null)
      ? slot.sha
      : null;
  } catch {
    return null;
  }
}

const parseJson = (text: string | null): Record<string, unknown> | null => {
  try {
    const value = JSON.parse(text ?? "") as unknown;
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** The sha a relaunch would apply: ready.json names a healthy current slot that is not the running one. */
export function resolveLocalRuntimeUpdate(input: {
  readonly runningSha: string | null;
  readonly appVersion: string;
  readonly readyJson: string | null;
  readonly slotJson: string | null;
  readonly shellSha?: string | null;
}): string | null {
  const ready = parseJson(input.readyJson);
  const slot = parseJson(input.slotJson);
  if (typeof ready?.sha !== "string" || ready.sha === input.runningSha) return null;
  return slot?.sha === ready.sha &&
    slot.appVersion === input.appVersion &&
    slot.healthy !== false &&
    (slot.shellSha ?? null) === (input.shellSha ?? null)
    ? ready.sha
    : null;
}

/** True when the running slot was marked bad: the UI must reload from the packaged build to match the server. */
export const shouldRelaunchAfterRollback = (runningSha: string | null, slotJson: string | null) =>
  runningSha !== null && parseJson(slotJson)?.healthy === false;

export const localRuntimeSlotDir = (stateDir: string) =>
  NodePath.join(stateDir, "local-runtime", "current");

export function readLocalRuntimeSlotSha(
  input: Pick<LocalRuntimeSlotInput, "isPackaged" | "platform" | "appVersion"> & {
    readonly stateDir: string;
  },
): string | null {
  const read = (file: string) => {
    try {
      return NodeFS.readFileSync(file, "utf8");
    } catch {
      return null;
    }
  };
  return resolveLocalRuntimeSlotSha({
    ...input,
    enabled: NodeFS.existsSync(NodePath.join(input.stateDir, "local-runtime", "enabled")),
    slotJson: read(NodePath.join(localRuntimeSlotDir(input.stateDir), "slot.json")),
    shellSha: readRunningShellSha(input.stateDir),
  });
}

export function readLocalRuntimeFiles(stateDir: string) {
  const read = (file: string) => {
    try {
      return NodeFS.readFileSync(file, "utf8");
    } catch {
      return null;
    }
  };
  const root = NodePath.join(stateDir, "local-runtime");
  return {
    enabled: NodeFS.existsSync(NodePath.join(root, "enabled")),
    readyJson: read(NodePath.join(root, "ready.json")),
    slotJson: read(NodePath.join(localRuntimeSlotDir(stateDir), "slot.json")),
  };
}

/** The stager reads this so its cleanup never deletes the slot the running server uses. */
export function writeRunningSha(stateDir: string, sha: string | null): void {
  try {
    NodeFS.writeFileSync(
      NodePath.join(stateDir, "local-runtime", "running.json"),
      JSON.stringify({ sha, appSha: readRunningShellSha(stateDir) }),
    );
  } catch {
    // The folder may be missing when hot apply is off.
  }
}

const slotRoot = (stateDir: string, sha: string) =>
  NodePath.join(stateDir, "local-runtime", "slots", sha);

const readText = (file: string) => {
  try {
    return NodeFS.readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

export const readSlotJson = (stateDir: string, sha: string) =>
  readText(NodePath.join(slotRoot(stateDir, sha), "slot.json"));

/** The staged sha whose web files were already copied into the running slot, or null. */
export function readWebAppliedSha(stateDir: string, runningSha: string): string | null {
  const applied = parseJson(
    readText(NodePath.join(slotRoot(stateDir, runningSha), "web-applied.json")),
  );
  return typeof applied?.sha === "string" ? applied.sha : null;
}

/** Web-only means both slots hold the same server bundle, so only the web files differ. */
export function isWebOnlyLocalUpdate(runningSlotJson: string | null, readySlotJson: string | null) {
  const running = parseJson(runningSlotJson)?.serverHash;
  const ready = parseJson(readySlotJson)?.serverHash;
  return typeof running === "string" && running !== "" && running === ready;
}

/** Copies the staged web files into the running slot, which its server serves live. index.html goes last. */
export function applyLocalRuntimeWeb(
  stateDir: string,
  runningSha: string,
  readySha: string,
): boolean {
  const from = NodePath.join(slotRoot(stateDir, readySha), "apps", "server", "dist", "client");
  const to = NodePath.join(slotRoot(stateDir, runningSha), "apps", "server", "dist", "client");
  try {
    if (!NodeFS.existsSync(NodePath.join(from, "index.html")) || !NodeFS.existsSync(to))
      return false;
    NodeFS.cpSync(from, to, {
      recursive: true,
      force: true,
      filter: (src) =>
        NodePath.basename(src) !== "index.html" || src !== NodePath.join(from, "index.html"),
    });
    NodeFS.copyFileSync(NodePath.join(from, "index.html"), NodePath.join(to, "index.html"));
    NodeFS.writeFileSync(
      NodePath.join(slotRoot(stateDir, runningSha), "web-applied.json"),
      JSON.stringify({ sha: readySha }),
    );
    return true;
  } catch {
    return false;
  }
}

export function markLocalRuntimeSlotUnhealthy(stateDir: string): void {
  const file = NodePath.join(localRuntimeSlotDir(stateDir), "slot.json");
  const slot = JSON.parse(NodeFS.readFileSync(file, "utf8")) as Record<string, unknown>;
  NodeFS.writeFileSync(file, JSON.stringify({ ...slot, healthy: false }));
}

// The slot has no node_modules, so bare imports that fail there resolve from server.asar.
export function slotResolveHookImportUrl(resourcesPath: string): string {
  const parent = NodeURL.pathToFileURL(
    NodePath.join(resourcesPath, "server.asar", "apps/server/dist/bin.mjs"),
  ).href;
  const hook = `export async function resolve(s,c,next){try{return await next(s,c)}catch(e){if(e?.code!=="ERR_MODULE_NOT_FOUND"||/^[./]|^[a-z]+:/i.test(s))throw e;return next(s,{...c,parentURL:${JSON.stringify(parent)}})}}`;
  const register = `import{register}from"node:module";register("data:text/javascript,${encodeURIComponent(hook)}");`;
  return `data:text/javascript,${encodeURIComponent(register)}`;
}

const appsDir = (stateDir: string) => NodePath.join(stateDir, "local-runtime", "apps");
const appFile = (stateDir: string) => NodePath.join(stateDir, "local-runtime", "app.json");

/** The sha of the local app this process runs from, or null for the installed app. */
export function readRunningShellSha(stateDir: string, execPath = process.execPath): string | null {
  const relative = NodePath.relative(appsDir(stateDir), execPath);
  const [sha, file] = relative.split(NodePath.sep);
  return sha && file && /^[0-9a-f]{40}$/.test(sha) ? sha : null;
}

interface LocalApp {
  readonly sha: string;
  readonly exe: string;
  readonly installedExe: string | null;
  readonly usable: boolean;
}

/** The rebuilt desktop app for this version. Not usable once a start failed or the version moved on. */
export function readLocalApp(stateDir: string, appVersion: string): LocalApp | null {
  const app = parseJson(readText(appFile(stateDir)));
  if (typeof app?.sha !== "string" || !/^[0-9a-f]{40}$/.test(app.sha)) return null;
  const exe = NodePath.join(appsDir(stateDir), app.sha, "Leonidas Code.exe");
  return {
    sha: app.sha,
    exe,
    installedExe: typeof app.installedExe === "string" ? app.installedExe : null,
    usable:
      NodeFS.existsSync(NodePath.join(stateDir, "local-runtime", "enabled")) &&
      app.appVersion === appVersion &&
      app.healthy !== false &&
      NodeFS.existsSync(exe),
  };
}

/** The program a relaunch or a fresh start must run: the local app while it is usable, else the installed one. */
export function resolveLaunchExe(
  stateDir: string,
  appVersion: string,
  execPath = process.execPath,
): string {
  const app = readLocalApp(stateDir, appVersion);
  if (app?.usable) return app.exe;
  return readRunningShellSha(stateDir, execPath) !== null && app?.installedExe
    ? app.installedExe
    : execPath;
}

const patchApp = (stateDir: string, patch: Record<string, unknown>) => {
  const app = parseJson(readText(appFile(stateDir)));
  if (app !== null) NodeFS.writeFileSync(appFile(stateDir), JSON.stringify({ ...app, ...patch }));
};

/**
 * Called when the local app starts and again when its server answers. A start that never got that
 * far leaves `starting` behind, and the next start of the installed app then drops the local app.
 */
export const markLocalAppStarting = (stateDir: string, starting: boolean): void =>
  patchApp(stateDir, { starting });

/**
 * The installed app's version, from package.json in its app.asar. The header is read by hand, because
 * Electron keeps an archive it opens open for the whole process, which would block the next installer.
 */
function readInstalledVersion(installedExe: string): string | null {
  const noAsar = process.noAsar;
  process.noAsar = true;
  let file: number | null = null;
  try {
    file = NodeFS.openSync(
      NodePath.join(NodePath.dirname(installedExe), "resources", "app.asar"),
      "r",
    );
    const read = (length: number, position: number) => {
      const bytes = Buffer.alloc(length);
      NodeFS.readSync(file!, bytes, 0, length, position);
      return bytes;
    };
    const head = read(16, 0);
    const index = JSON.parse(read(head.readUInt32LE(12), 16).toString("utf8"));
    const entry = index.files["package.json"];
    const body = read(entry.size, 8 + head.readUInt32LE(4) + Number(entry.offset));
    const { version } = JSON.parse(body.toString("utf8")) as { version?: unknown };
    return typeof version === "string" ? version : null;
  } catch {
    return null;
  } finally {
    if (file !== null) NodeFS.closeSync(file);
    process.noAsar = noAsar;
  }
}

/**
 * At start: the program to hand over to, or null to run this one. The installed app hands over to the
 * usable local app. A local app that is no longer the one to run hands back: the installer and the
 * notifications open whichever local app Electron last wrote into the Start menu shortcut.
 */
export function takeLocalAppHandover(
  stateDir: string,
  appVersion: string,
  execPath = process.execPath,
): string | null {
  const runningSha = readRunningShellSha(stateDir, execPath);
  const installedExe = readLocalApp(stateDir, appVersion)?.installedExe ?? null;
  // A local app compares with the installed version, which an update may have moved past its own.
  const version =
    runningSha !== null && installedExe !== null
      ? (readInstalledVersion(installedExe) ?? appVersion)
      : appVersion;
  const app = readLocalApp(stateDir, version);
  const fallback = runningSha !== null ? installedExe : null;
  if (!app?.usable) return fallback;
  if (app.sha === runningSha) return null;
  if (parseJson(readText(appFile(stateDir)))?.starting === true) {
    patchApp(stateDir, { healthy: false, starting: false });
    return fallback;
  }
  return app.exe;
}

const readChanges = (stateDir: string): ReadonlyArray<Record<string, unknown>> => {
  const dir = NodePath.join(stateDir, "local-runtime", "changes");
  try {
    return NodeFS.readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .map((name) => parseJson(readText(NodePath.join(dir, name))))
      .filter((change) => change !== null);
  } catch {
    return [];
  }
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
const list = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);
const CHANGE_STATUSES = ["approved", "landing", "not_landed", "conflict"] as const;

/** Notes inside a slot or a local app, by the file the stager wrote. */
const readContents = (stateDir: string, sha: string | null) => {
  if (sha === null) return [];
  const contents =
    parseJson(readSlotJson(stateDir, sha)) ??
    parseJson(readText(NodePath.join(appsDir(stateDir), sha, "local-app.json")));
  return list(contents?.changes).flatMap((entry) => {
    const { id, note } = (entry ?? {}) as Record<string, unknown>;
    return typeof id === "string" && typeof note === "string" ? [{ id, note }] : [];
  });
};

/** Everything the update window shows about local builds. `runningSha` includes web files applied live. */
export function readLocalBuild(input: {
  readonly stateDir: string;
  readonly runningSha: string | null;
  readonly readySha: string | null;
  readonly applies: DesktopLocalBuild["applies"];
}): DesktopLocalBuild {
  const status = parseJson(readText(NodePath.join(input.stateDir, "local-runtime", "status.json")));
  const running = readContents(input.stateDir, input.runningSha);
  const runningIds = new Set(running.map((entry) => entry.id));
  const shown = input.readySha === null ? running : readContents(input.stateDir, input.readySha);
  const busy = status?.state === "building" || status?.state === "failed" ? status.state : null;
  return {
    state: busy ?? (input.readySha === null ? "idle" : "ready"),
    message: busy === "failed" ? text(status?.message) : "",
    applies: input.applies,
    notes: shown.map((entry) => ({ ...entry, isNew: !runningIds.has(entry.id) })),
    changes: readChanges(input.stateDir)
      .flatMap((change) => {
        const id = text(change.id);
        const sha = text(change.sha);
        const changeStatus = CHANGE_STATUSES.find((known) => known === change.status);
        if (id === "" || sha === "" || changeStatus === undefined) return [];
        return [
          {
            id,
            sha,
            threadId: text(change.threadId),
            notes: list(change.notes).filter((note) => typeof note === "string"),
            status: changeStatus,
            error: text(change.error),
            approvedAt: text(change.approvedAt),
            live: runningIds.has(`${id}:${sha}`),
          },
        ];
      })
      .sort((left, right) => left.approvedAt.localeCompare(right.approvedAt)),
  };
}

/** Takes a change out. The scheduled watcher builds without it. False when it is landing or gone. */
export function removeLocalChangeFile(stateDir: string, id: string): boolean {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) return false;
  const file = NodePath.join(stateDir, "local-runtime", "changes", `${id}.json`);
  const change = parseJson(readText(file));
  if (change === null || change.status === "landing") return false;
  NodeFS.rmSync(file, { force: true });
  return true;
}

/** Runs the scheduled watcher now. If that fails, it still runs by itself within 2 minutes. */
export function startLocalBuildWatcher(): void {
  NodeChildProcess.execFile(
    "schtasks",
    ["/run", "/tn", "Leonidas-LocalRuntime-Watch"],
    { windowsHide: true, timeout: 10_000 },
    () => {},
  );
}
