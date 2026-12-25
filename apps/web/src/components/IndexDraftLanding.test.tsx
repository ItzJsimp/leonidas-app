import { EnvironmentId, ProjectId, type AiosWorkspaceSummary } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Project } from "~/types";

const mocks = vi.hoisted(() => ({
  projects: [] as Project[],
  bootstrapped: true,
  workspace: {
    environmentId: null as EnvironmentId | null,
    workspaces: [] as ReadonlyArray<AiosWorkspaceSummary>,
    active: undefined as AiosWorkspaceSummary | undefined,
    scope: {} as { readonly workspaceId?: string },
    scopeReady: false,
    projectScopeReady: false,
  },
}));

vi.mock("~/state/entities", () => ({
  useProjects: () => mocks.projects,
  useServerConfigs: () => new Map(),
  useThreadShells: () => [],
  useAllEnvironmentShellsBootstrapped: () => mocks.bootstrapped,
}));

vi.mock("~/state/environments", () => ({
  useEnvironments: () => ({ environments: [], isReady: true }),
  usePrimaryEnvironmentId: () => mocks.workspace.environmentId,
}));

vi.mock("~/hooks/useHandleNewThread", () => ({
  useNewThreadHandler: () => vi.fn(async () => null),
}));

vi.mock("~/hooks/useScratchProject", () => ({
  useScratchProject: () => ({
    scratchEnvironmentId: () => null,
    startScratchThread: vi.fn(async () => undefined),
  }),
}));

vi.mock("~/components/workspace/useProjectAiosWorkspace", () => ({
  useProjectAiosWorkspace: () => mocks.workspace,
}));

vi.mock("~/components/ui/sidebar", () => ({
  SidebarInset: ({ children }: { readonly children?: React.ReactNode }) => <div>{children}</div>,
}));

import { IndexDraftLanding } from "~/routes/_chat.index";

const LOCAL = EnvironmentId.make("local");
const REMOTE = EnvironmentId.make("remote");

function project(id: string, environmentId: EnvironmentId = LOCAL): Project {
  return {
    id: ProjectId.make(id),
    environmentId,
    name: id,
    cwd: `/${id}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
  } as unknown as Project;
}

function workspaceSummary(
  id: string,
  projectIds: ProjectId[],
  isDefault = false,
): AiosWorkspaceSummary {
  return {
    id,
    name: id,
    root: `/aios/${id}`,
    status: "ready",
    isDefault,
    projectIds,
    hiddenProjectIds: [],
  } as unknown as AiosWorkspaceSummary;
}

beforeEach(() => {
  mocks.projects = [];
  mocks.bootstrapped = true;
  mocks.workspace = {
    environmentId: LOCAL,
    workspaces: [],
    active: undefined,
    scope: {},
    scopeReady: false,
    projectScopeReady: false,
  };
});

describe("IndexDraftLanding", () => {
  it("does not flash NoProjectsHero while projects exist and workspace scope is still loading", () => {
    mocks.projects = [project("proj-a")];
    mocks.workspace = {
      environmentId: LOCAL,
      workspaces: [],
      active: undefined,
      scope: {},
      scopeReady: false,
      projectScopeReady: false,
    };

    const html = renderToStaticMarkup(<IndexDraftLanding />);
    expect(html).not.toContain("What should we work on?");
    expect(html).not.toContain("Add project");
  });

  it("shows NoProjectsHero when bootstrapped with genuinely no projects", () => {
    mocks.projects = [];

    const html = renderToStaticMarkup(<IndexDraftLanding />);
    expect(html).toContain("What should we work on?");
    expect(html).toContain("Add project");
  });

  it("does not flash NoProjectsHero for remote-only projects when primary environment is null", () => {
    mocks.projects = [project("proj-remote", REMOTE)];
    mocks.workspace = {
      environmentId: null,
      workspaces: [],
      active: undefined,
      scope: {},
      scopeReady: false,
      projectScopeReady: false,
    };

    const html = renderToStaticMarkup(<IndexDraftLanding />);
    expect(html).not.toContain("What should we work on?");
    expect(html).not.toContain("Add project");
  });

  it("shows NoProjectsHero when workspace scope is ready and the active workspace has no projects", () => {
    const emptyWorkspace = workspaceSummary("empty-ws", [], false);
    const otherWorkspace = workspaceSummary("main-ws", [ProjectId.make("proj-a")], true);
    mocks.projects = [project("proj-a")];
    mocks.workspace = {
      environmentId: LOCAL,
      workspaces: [emptyWorkspace, otherWorkspace],
      active: emptyWorkspace,
      scope: { workspaceId: "empty-ws" },
      scopeReady: true,
      projectScopeReady: true,
    };

    const html = renderToStaticMarkup(<IndexDraftLanding />);
    expect(html).toContain("What should we work on?");
    expect(html).toContain("Add project");
  });
});
