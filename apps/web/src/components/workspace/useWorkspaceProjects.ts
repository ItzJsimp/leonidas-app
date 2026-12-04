import type { ScopedProjectRef } from "@t3tools/contracts";
import type { Project } from "~/types";
import { useProjectAiosWorkspace } from "./useProjectAiosWorkspace";
import { chatProjectsForWorkspace } from "./aiosWorkspace.logic";

/** Projects visible in the active workspace for new-chat defaults and project pickers. */
export function useWorkspaceProjects(
  projects: ReadonlyArray<Project>,
  projectRef: ScopedProjectRef | null = null,
) {
  const workspace = useProjectAiosWorkspace(projectRef);
  const { environmentId, workspaces, active } = workspace;
  const ready = workspace.projectScopeReady ?? workspace.scopeReady;
  return ready ? chatProjectsForWorkspace({ environmentId, workspaces, active, projects }) : [];
}
