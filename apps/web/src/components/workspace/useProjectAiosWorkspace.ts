import type { AiosWorkspaceSummary, ScopedProjectRef } from "@t3tools/contracts";
import { useEffect } from "react";
import { aiosWorkspacesQuery } from "~/state/aiosWorkspaces";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { workspaceForProject, workspaceScopeInput } from "./aiosWorkspace.logic";
import { useAiosWorkspaceStore } from "./aiosWorkspaceStore";

const NONE: ReadonlyArray<AiosWorkspaceSummary> = [];

/** A chat stays in its project's workspace; a new chat uses the chosen workspace. */
export function useProjectAiosWorkspace(projectRef: ScopedProjectRef | null = null) {
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const environmentId = projectRef?.environmentId ?? primaryEnvironmentId;
  const query = useEnvironmentQuery(
    environmentId ? aiosWorkspacesQuery({ environmentId, input: {} }) : null,
  );
  const cachedWorkspaces = useAiosWorkspaceStore((store) =>
    environmentId ? store.cached?.[environmentId] : undefined,
  );
  const setCached = useAiosWorkspaceStore((store) => store.setCached);
  const workspaces = query.data?.workspaces ?? cachedWorkspaces ?? NONE;
  const chosenId = useAiosWorkspaceStore((store) =>
    environmentId ? store.chosen[environmentId] : undefined,
  );
  const active = workspaceForProject(workspaces, projectRef?.projectId, chosenId);
  const scope = workspaceScopeInput(active?.id ?? undefined);

  useEffect(() => {
    if (environmentId && query.data !== null) setCached?.(environmentId, query.data.workspaces);
  }, [environmentId, query.data, setCached]);

  return {
    environmentId,
    workspaces,
    active,
    scope,
    scopeReady: query.data !== null,
    projectScopeReady: query.data !== null || cachedWorkspaces !== undefined,
  };
}
