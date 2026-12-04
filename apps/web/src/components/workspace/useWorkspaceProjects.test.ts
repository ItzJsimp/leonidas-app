import { EnvironmentId, ProjectId, type AiosWorkspaceSummary } from "@t3tools/contracts";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Project } from "~/types";

const state = vi.hoisted(() => ({
  data: null as { workspaces: ReadonlyArray<AiosWorkspaceSummary> } | null,
  chosen: {} as Record<string, string>,
  cached: {} as Record<string, ReadonlyArray<AiosWorkspaceSummary>>,
  setCached: vi.fn(),
}));

vi.mock("react", () => ({
  useMemo: <T>(fn: () => T) => fn(),
  useEffect: (fn: () => void) => fn(),
}));
vi.mock("~/state/environments", () => ({
  usePrimaryEnvironmentId: () => EnvironmentId.make("primary"),
}));
vi.mock("~/state/aiosWorkspaces", () => ({ aiosWorkspacesQuery: () => ({}) }));
vi.mock("~/state/query", () => ({
  useEnvironmentQuery: () => ({ data: state.data, error: null, refresh: vi.fn() }),
}));
vi.mock("./aiosWorkspaceStore", () => ({
  useAiosWorkspaceStore: (select: (store: unknown) => unknown) =>
    select({
      chosen: state.chosen,
      cached: state.cached,
      setCached: state.setCached,
    }),
}));

import { useWorkspaceProjects } from "./useWorkspaceProjects";

const ENV = EnvironmentId.make("primary");
const P1 = ProjectId.make("p1");
const P2 = ProjectId.make("p2");

const PROJECTS = [
  { id: P1, environmentId: ENV } as Project,
  { id: P2, environmentId: ENV } as Project,
];

function summary(patch: Partial<AiosWorkspaceSummary>): AiosWorkspaceSummary {
  return {
    root: "/aios",
    status: "ready",
    id: "personal",
    name: "Personal",
    type: "personal",
    error: null,
    isDefault: true,
    projectIds: [],
    ...patch,
  };
}

beforeEach(() => {
  state.data = null;
  state.chosen = {};
  state.cached = {};
  state.setCached.mockClear();
});

describe("useWorkspaceProjects", () => {
  it("returns all projects before live load when cached workspace list is empty (no AIOS)", () => {
    state.cached = { [ENV]: [] };

    expect(useWorkspaceProjects(PROJECTS)).toEqual(PROJECTS);
  });

  it("scopes cached projects to the chosen workspace before live load", () => {
    state.chosen = { [ENV]: "business" };
    state.cached = {
      [ENV]: [
        summary({ id: "personal", isDefault: true, projectIds: [P1] }),
        summary({ id: "business", isDefault: false, projectIds: [P2] }),
      ],
    };

    expect(useWorkspaceProjects(PROJECTS).map((project) => project.id)).toEqual([P2]);
  });

  it("waits when neither live data nor cached workspaces exist", () => {
    expect(useWorkspaceProjects(PROJECTS)).toEqual([]);
  });

  it("caches live workspace data and prefers it over stale cache", () => {
    state.cached = { [ENV]: [] };
    const liveWorkspaces = [
      summary({ id: "personal", isDefault: true, projectIds: [P1] }),
      summary({ id: "business", isDefault: false, projectIds: [P2] }),
    ];
    state.data = { workspaces: liveWorkspaces };

    expect(useWorkspaceProjects(PROJECTS).map((project) => project.id)).toEqual([P1]);
    expect(state.setCached).toHaveBeenCalledWith(ENV, liveWorkspaces);
  });
});
