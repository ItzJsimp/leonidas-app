import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";

import { scopeToWorkspace } from "~/components/workspace/aiosWorkspace.logic";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useClientSettings } from "~/hooks/useSettings";
import { selectProjectGroupingSettings } from "~/logicalProject";
import {
  buildSidebarProjectSnapshots,
  type SidebarProjectSnapshot,
} from "~/sidebarProjectGrouping";
import { useProjects, useServerConfigs, useThreadShells } from "~/state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";

export interface ProjectGroups {
  readonly groups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}

/**
 * The projects of the active workspace, grouped the way the chat list groups them, with their
 * chats. Null until the workspace and the caller are `ready`.
 */
export function useProjectGroups(ready: boolean): ProjectGroups | null {
  const projects = useProjects();
  const threads = useThreadShells();
  const configs = useServerConfigs();
  const settings = useClientSettings(selectProjectGroupingSettings);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const { environmentId, workspaces, active, scopeReady } = useActiveAiosWorkspace();
  if (!scopeReady || !ready) return null;
  const scoped = scopeToWorkspace({ environmentId, workspaces, active, projects, threads });
  const labels = new Map(environments.map((entry) => [entry.environmentId, entry.label]));
  return {
    groups: buildSidebarProjectSnapshots({
      projects: scoped.projects.filter(
        (project) =>
          !isScratchProject(project, configs.get(project.environmentId)?.scratchWorkspaceRoot),
      ),
      settings,
      primaryEnvironmentId,
      resolveEnvironmentLabel: (id) => labels.get(id) ?? null,
    }),
    threads: scoped.threads,
  };
}
