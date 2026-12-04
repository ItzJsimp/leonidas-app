import type { AiosWorkspaceSummary, ProjectId } from "@t3tools/contracts";
import { create } from "zustand";

// Per device: which AIOS workspace this window shows, keyed by environment id.
const ACTIVE_WORKSPACE_KEY = "leonidas:workspace:active";
// Per device: last known AIOS workspace list per environment, so cached shells scope immediately.
export const WORKSPACE_LIST_CACHE_KEY = "leonidas:workspace:list:v1";
const MAX_CACHED_ENVIRONMENTS = 32;

const WORKSPACE_STATUSES = new Set(["ready", "missing", "invalid"]);
const WORKSPACE_TYPES = new Set(["personal", "business", "trading"]);

function readStored(): Readonly<Record<string, string>> {
  if (typeof window === "undefined") return {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(ACTIVE_WORKSPACE_KEY) ?? "{}");
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

function isStringArray(value: unknown): value is ReadonlyArray<string> {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseWorkspaceSummary(raw: unknown): AiosWorkspaceSummary | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (
    typeof record.root !== "string" ||
    typeof record.status !== "string" ||
    !WORKSPACE_STATUSES.has(record.status) ||
    (record.id !== null && typeof record.id !== "string") ||
    (record.name !== null && typeof record.name !== "string") ||
    (record.type !== null &&
      (typeof record.type !== "string" || !WORKSPACE_TYPES.has(record.type))) ||
    (record.error !== null && typeof record.error !== "string") ||
    typeof record.isDefault !== "boolean" ||
    !isStringArray(record.projectIds) ||
    (record.hiddenProjects !== undefined && !isStringArray(record.hiddenProjects)) ||
    (record.crewPack !== undefined && typeof record.crewPack !== "string")
  ) {
    return null;
  }
  return {
    root: record.root,
    status: record.status as AiosWorkspaceSummary["status"],
    id: record.id,
    name: record.name,
    type: record.type as AiosWorkspaceSummary["type"],
    error: record.error,
    isDefault: record.isDefault,
    projectIds: record.projectIds as ReadonlyArray<ProjectId>,
    ...(record.hiddenProjects !== undefined ? { hiddenProjects: record.hiddenProjects } : {}),
    ...(record.crewPack !== undefined ? { crewPack: record.crewPack } : {}),
  };
}

function readStoredWorkspaces(): Readonly<Record<string, ReadonlyArray<AiosWorkspaceSummary>>> {
  if (typeof window === "undefined") return {};
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(WORKSPACE_LIST_CACHE_KEY) ?? "{}",
    );
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Record<string, ReadonlyArray<AiosWorkspaceSummary>> = {};
    for (const [envId, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      const summaries: AiosWorkspaceSummary[] = [];
      let valid = true;
      for (const item of list) {
        const parsedItem = parseWorkspaceSummary(item);
        if (parsedItem === null) {
          valid = false;
          break;
        }
        summaries.push(parsedItem);
      }
      if (valid) out[envId] = summaries;
    }
    return out;
  } catch {
    return {};
  }
}

interface AiosWorkspaceStore {
  /** The id the user picked, per environment. */
  readonly chosen: Readonly<Record<string, string>>;
  /** The id the app resolved and shows now, per environment (set by the active-workspace hook). */
  readonly resolved: Readonly<Record<string, string | undefined>>;
  /** Last known workspace summaries per environment, persisted across launches. */
  readonly cached: Readonly<Record<string, ReadonlyArray<AiosWorkspaceSummary>>>;
  readonly choose: (environmentId: string, workspaceId: string) => void;
  readonly setResolved: (environmentId: string, workspaceId: string | undefined) => void;
  readonly setCached: (
    environmentId: string,
    workspaces: ReadonlyArray<AiosWorkspaceSummary>,
  ) => void;
}

const initialCached = readStoredWorkspaces();
const serializedCached = new Map<string, string>(
  Object.entries(initialCached).map(([envId, list]) => [envId, JSON.stringify(list)]),
);

export const useAiosWorkspaceStore = create<AiosWorkspaceStore>((set, get) => ({
  chosen: readStored(),
  resolved: {},
  cached: initialCached,
  choose: (environmentId, workspaceId) => {
    const chosen = { ...get().chosen, [environmentId]: workspaceId };
    try {
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, JSON.stringify(chosen));
    } catch {
      // Storage full or blocked: the choice still applies for this session.
    }
    set({ chosen, resolved: { ...get().resolved, [environmentId]: workspaceId } });
  },
  setResolved: (environmentId, workspaceId) => {
    if (get().resolved[environmentId] === workspaceId) return;
    set({ resolved: { ...get().resolved, [environmentId]: workspaceId } });
  },
  setCached: (environmentId, workspaces) => {
    const encoded = JSON.stringify(workspaces);
    if (serializedCached.get(environmentId) === encoded) return;
    serializedCached.set(environmentId, encoded);
    const cached: Record<string, ReadonlyArray<AiosWorkspaceSummary>> = { ...get().cached };
    delete cached[environmentId];
    cached[environmentId] = workspaces;
    const keys = Object.keys(cached);
    if (keys.length > MAX_CACHED_ENVIRONMENTS) {
      for (const staleKey of keys.slice(0, keys.length - MAX_CACHED_ENVIRONMENTS)) {
        delete cached[staleKey];
        serializedCached.delete(staleKey);
      }
    }
    try {
      window.localStorage.setItem(WORKSPACE_LIST_CACHE_KEY, JSON.stringify(cached));
    } catch {
      // Storage full or blocked: keep the in-memory cache for this session.
    }
    set({ cached });
  },
}));

/** The active workspace id for card writes made outside React render (event handlers). */
export function activeWorkspaceId(environmentId: string | null): string | undefined {
  return environmentId === null
    ? undefined
    : useAiosWorkspaceStore.getState().resolved[environmentId];
}
