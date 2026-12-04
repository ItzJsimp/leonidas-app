import { connectionProjectionPhase } from "@t3tools/client-runtime/connection";
import { T3_PROJECT_FILE_NAME, type EnvironmentId, type T3ProjectFile } from "@t3tools/contracts";
import { parseT3ProjectFile } from "@t3tools/shared/t3ProjectFile";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";

import {
  getProjectFileQueryAtom,
  resolveProjectFileQueryData,
} from "~/components/files/projectFilesQueryState";
import { environmentCatalog } from "~/connection/catalog";
import { appAtomRegistry } from "~/rpc/atomRegistry";

export const T3_PROJECT_FILE_CACHE_KEY = "leonidas:t3-project-file:v1";
const MAX_CACHED_PROJECT_FILES = 64;

function projectFileCacheKey(environmentId: EnvironmentId, workspaceRoot: string): string {
  return `${environmentId}\0${workspaceRoot}`;
}

function readCachedProjectFileMap(): Record<string, T3ProjectFile | null> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage?.getItem(T3_PROJECT_FILE_CACHE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Record<string, T3ProjectFile | null> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === null) {
        out[key] = null;
      } else if (typeof value === "object") {
        const reparsed = parseT3ProjectFile(JSON.stringify(value));
        if (reparsed !== null) out[key] = reparsed;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function readCachedProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): T3ProjectFile | null {
  return readCachedProjectFileMap()[projectFileCacheKey(environmentId, workspaceRoot)] ?? null;
}

function writeCachedProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  value: T3ProjectFile | null,
): void {
  if (typeof window === "undefined") return;
  try {
    const cacheKey = projectFileCacheKey(environmentId, workspaceRoot);
    const map = readCachedProjectFileMap();
    delete map[cacheKey];
    map[cacheKey] = value;
    const keys = Object.keys(map);
    if (keys.length > MAX_CACHED_PROJECT_FILES) {
      for (const staleKey of keys.slice(0, keys.length - MAX_CACHED_PROJECT_FILES)) {
        delete map[staleKey];
      }
    }
    window.localStorage?.setItem(T3_PROJECT_FILE_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

function isEnvironmentDisconnected(environmentId: EnvironmentId): boolean {
  const raw = appAtomRegistry.get(environmentCatalog.stateAtom(environmentId));
  if (!AsyncResult.isAsyncResult(raw)) return false;
  const state = AsyncResult.value(raw);
  return Option.isSome(state) && connectionProjectionPhase(state.value) !== "ready";
}

export async function readT3ProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): Promise<T3ProjectFile | null> {
  const query = getProjectFileQueryAtom(environmentId, workspaceRoot, T3_PROJECT_FILE_NAME);
  const cachedData = resolveProjectFileQueryData(
    environmentId,
    workspaceRoot,
    T3_PROJECT_FILE_NAME,
    Option.getOrNull(AsyncResult.value(appAtomRegistry.get(query))),
  );
  if (cachedData !== null) {
    return cachedData.truncated ? null : parseT3ProjectFile(cachedData.contents);
  }
  if (isEnvironmentDisconnected(environmentId)) {
    return readCachedProjectFile(environmentId, workspaceRoot);
  }
  const result = await executeAtomQuery(appAtomRegistry, query, {
    reportDefect: false,
    reportFailure: false,
  });
  const data = resolveProjectFileQueryData(
    environmentId,
    workspaceRoot,
    T3_PROJECT_FILE_NAME,
    result._tag === "Success" ? result.value : null,
  );
  const parsed =
    data === null || data.exists === false || data.truncated
      ? null
      : parseT3ProjectFile(data.contents);
  if (result._tag === "Success") {
    writeCachedProjectFile(environmentId, workspaceRoot, parsed);
  }
  return parsed;
}
