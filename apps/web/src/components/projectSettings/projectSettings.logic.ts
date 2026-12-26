import { normalizeProjectPathForComparison } from "@t3tools/shared/path";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

type Member = { readonly environmentId: string; readonly id: string };

export const memberKey = (member: Member): string => `${member.environmentId}:${member.id}`;

/** The project in the address. A folder change gives a project a new key, so its members decide. */
export function findShownProject(
  groups: ReadonlyArray<SidebarProjectSnapshot>,
  projectKey: string,
  shownMembers: ReadonlyArray<string>,
): SidebarProjectSnapshot | null {
  return (
    groups.find((group) => group.projectKey === projectKey) ??
    groups.find((group) =>
      group.memberProjects.some((member) => shownMembers.includes(memberKey(member))),
    ) ??
    null
  );
}

const nameParts = (path: string) => path.split(/[\\/]+/).filter(Boolean);

/** The folders that projects use, each once. Two folders with one name also show their parent. */
export function folderChoices(
  paths: ReadonlyArray<string>,
): ReadonlyArray<{ readonly path: string; readonly label: string }> {
  const unique = new Map<string, string>();
  for (const path of paths) {
    const key = normalizeProjectPathForComparison(path);
    if (!unique.has(key)) unique.set(key, path);
  }
  const all = [...unique.values()];
  const name = (path: string) => nameParts(path).at(-1) ?? path;
  return all
    .map((path) => ({
      path,
      label:
        all.filter((other) => name(other).toLowerCase() === name(path).toLowerCase()).length > 1
          ? nameParts(path).slice(-2).join("/")
          : name(path),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** The folder to list for a typed "Start in" value, and the part of the value that names it. */
export function startInListing(workspaceRoot: string, text: string) {
  const separator = workspaceRoot.includes("\\") ? "\\" : "/";
  const typed = text.replaceAll("\\", "/").replace(/^\/+/, "");
  const parent = typed.slice(0, typed.lastIndexOf("/") + 1);
  const root = workspaceRoot.replace(/[\\/]+$/, "");
  return {
    parent,
    leaf: typed.slice(parent.length).toLowerCase(),
    path: `${root}${separator}${parent.replaceAll("/", separator)}`,
  };
}

export function deleteProjectQuestion(memberCount: number): string {
  return memberCount > 1
    ? "Delete this project and its chats on every computer? The folders stay."
    : "Delete this project and its chats? The folder stays.";
}
