import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import type { ClientSettings, ProjectListView } from "@t3tools/contracts/settings";
import { useEffect, useRef } from "react";

import { usePrimaryEnvironmentId } from "../state/environments";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import { updateClientSettings, useClientSettings, useClientSettingsHydrated } from "./useSettings";

export const projectListViewOf = (settings: ClientSettings): ProjectListView => ({
  groupingMode: settings.sidebarProjectGroupingMode,
  groupingOverrides: settings.sidebarProjectGroupingOverrides,
  sortOrder: settings.sidebarProjectSortOrder,
});

const keyOf = (view: ProjectListView) =>
  JSON.stringify([
    view.groupingMode,
    Object.entries(view.groupingOverrides).toSorted(([a], [b]) => (a < b ? -1 : 1)),
    view.sortOrder,
  ]);

type Step =
  | { readonly do: "nothing" }
  | { readonly do: "apply"; readonly view: ProjectListView }
  | { readonly do: "publish"; readonly view: ProjectListView };

/**
 * Keeps the project list the same on every device of one computer. `synced` is the view this device
 * last shared with the server, or null before the first sync. A local change after that is the
 * user's, so it is published. Any other difference comes from another device, so it is applied.
 * Only the desktop app starts the shared view: a phone with default settings must not overwrite it.
 */
export function projectListStep(input: {
  readonly server: ProjectListView | null;
  readonly local: ProjectListView;
  readonly synced: ProjectListView | null;
  readonly isDesktop: boolean;
}): Step {
  const { server, local, synced, isDesktop } = input;
  const changedHere = synced !== null && keyOf(local) !== keyOf(synced);
  if (server === null)
    return isDesktop || changedHere ? { do: "publish", view: local } : { do: "nothing" };
  if (keyOf(server) === keyOf(local)) return { do: "nothing" };
  return changedHere && keyOf(server) === keyOf(synced)
    ? { do: "publish", view: local }
    : { do: "apply", view: server };
}

/** Mount once. The settings of the linked computer decide how its projects are listed. */
export function ProjectListSync() {
  const environmentId = usePrimaryEnvironmentId();
  const hydrated = useClientSettingsHydrated();
  return environmentId && hydrated ? (
    <ProjectListSyncFor key={environmentId} environmentId={environmentId} />
  ) : null;
}

function ProjectListSyncFor({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId)) ?? null;
  const update = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const canPublish = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  const local = projectListViewOf(useClientSettings());
  const server = settings?.projectListView ?? null;
  const loaded = settings !== null;
  const synced = useRef<ProjectListView | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const step = projectListStep({
      server,
      local,
      synced: synced.current,
      isDesktop: Boolean(window.desktopBridge),
    });
    // `synced` moves when the server sends the new view back, so a failed save is sent again later.
    if (step.do === "publish") {
      if (canPublish)
        void update({ environmentId, input: { patch: { projectListView: step.view } } });
      return;
    }
    const view = step.do === "apply" ? step.view : local;
    synced.current = view;
    if (step.do === "apply")
      void updateClientSettings({
        sidebarProjectGroupingMode: view.groupingMode,
        sidebarProjectGroupingOverrides: view.groupingOverrides,
        sidebarProjectSortOrder: view.sortOrder,
      });
  }, [canPublish, environmentId, loaded, local, server, update]);
  return null;
}
