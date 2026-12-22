// @effect-diagnostics nodeBuiltinImport:off -- The desktop environment is built synchronously at startup, so the slot files are read with sync Node calls.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

// Opt-in staged backend (hot apply). The stager writes the slot; this file only reads it.
export interface LocalRuntimeSlotInput {
  readonly isPackaged: boolean;
  readonly platform: NodeJS.Platform;
  readonly appVersion: string;
  readonly enabled: boolean;
  readonly slotJson: string | null;
}

export function resolveLocalRuntimeSlotSha(input: LocalRuntimeSlotInput): string | null {
  if (!input.isPackaged || input.platform !== "win32" || !input.enabled) return null;
  try {
    const slot = JSON.parse(input.slotJson ?? "") as {
      sha?: unknown;
      appVersion?: unknown;
      healthy?: unknown;
    };
    return typeof slot.sha === "string" &&
      slot.appVersion === input.appVersion &&
      slot.healthy !== false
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
}): string | null {
  const ready = parseJson(input.readyJson);
  const slot = parseJson(input.slotJson);
  if (typeof ready?.sha !== "string" || ready.sha === input.runningSha) return null;
  return slot?.sha === ready.sha && slot.appVersion === input.appVersion && slot.healthy !== false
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
export function writeRunningSha(stateDir: string, sha: string): void {
  try {
    NodeFS.writeFileSync(
      NodePath.join(stateDir, "local-runtime", "running.json"),
      JSON.stringify({ sha }),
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
