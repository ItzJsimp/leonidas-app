import type { AiosWorkspaceSummary } from "@t3tools/contracts";
import { useEffect } from "react";

import { aiosWorkspacesQuery } from "~/state/aiosWorkspaces";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";

import { pickActiveWorkspace, workspaceScopeInput } from "./aiosWorkspace.logic";
import { useAiosWorkspaceStore } from "./aiosWorkspaceStore";

const NO_WORKSPACES: ReadonlyArray<AiosWorkspaceSummary> = [];

/**
 * The AIOS workspace this window shows (ADR-0080). `scope` goes into every Command request.
 * `scopeReady` stays false until the live list loads, so writes never target the wrong workspace;
 * `workspaces` falls back to the last persisted list so cached views stay scoped before connect.
 */
export function useActiveAiosWorkspace() {
  const environmentId = usePrimaryEnvironmentId();
  const query = useEnvironmentQuery(
    environmentId ? aiosWorkspacesQuery({ environmentId, input: {} }) : null,
  );
  const cachedWorkspaces = useAiosWorkspaceStore((store) =>
    environmentId ? store.cached?.[environmentId] : undefined,
  );
  const workspaces = query.data?.workspaces ?? cachedWorkspaces ?? NO_WORKSPACES;
  const chosenId = useAiosWorkspaceStore((store) =>
    environmentId ? store.chosen[environmentId] : undefined,
  );
  const choose = useAiosWorkspaceStore((store) => store.choose);
  const setResolved = useAiosWorkspaceStore((store) => store.setResolved);
  const setCached = useAiosWorkspaceStore((store) => store.setCached);
  const active = pickActiveWorkspace(workspaces, chosenId);
  const loaded = query.data !== null;
  // A failed load keeps the chosen scope, so a view never falls back to the default workspace.
  const activeId = loaded ? (active?.id ?? undefined) : chosenId;
  const scope = workspaceScopeInput(activeId);

  useEffect(() => {
    if (environmentId && loaded) setResolved(environmentId, activeId);
  }, [environmentId, loaded, activeId, setResolved]);

  useEffect(() => {
    if (environmentId && query.data !== null) setCached?.(environmentId, query.data.workspaces);
  }, [environmentId, query.data, setCached]);

  return {
    environmentId,
    workspaces,
    active,
    scope,
    scopeReady: loaded,
    refresh: query.refresh,
    choose: (workspaceId: string) => {
      if (environmentId) choose(environmentId, workspaceId);
    },
  };
}
