import { useAllEnvironmentProjectSnapshotsReady } from "~/state/entities";

import { projectRows, type ProjectRow } from "./projects.logic";
import { useProjectGroups } from "./useProjectGroups";

/** The projects of the active workspace, grouped the way the chat list groups them. */
export function useProjectRows(): { readonly rows: ProjectRow[] | null } {
  const list = useProjectGroups(useAllEnvironmentProjectSnapshotsReady());
  if (list === null) return { rows: null };
  const groups = list.groups.map((group) => ({
    key: group.projectKey,
    name: group.displayName,
    memberKeys: group.memberProjects.map((member) => `${member.environmentId}:${member.id}`),
  }));
  const chats = list.threads.map((thread) => ({
    id: thread.id,
    environmentId: thread.environmentId,
    projectKey: `${thread.environmentId}:${thread.projectId}`,
    at: thread.lastActivityAt ?? thread.updatedAt,
    archived: thread.archivedAt !== null,
  }));
  return { rows: projectRows(groups, chats) };
}
