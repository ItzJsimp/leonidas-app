import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ServerConfig } from "@t3tools/contracts";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";

import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { chatHelper } from "../projectChat/workTab.logic";
import { hasUnseenCompletion, resolveSidebarThreadStatus } from "../Sidebar.logic";

const DAY_MS = 86_400_000;

export type ListedState = "waiting" | "failed" | "working" | "review" | "idle";

export interface ListedChat {
  readonly thread: EnvironmentThreadShell;
  readonly state: ListedState;
  /** The open pull request that waits for a review. */
  readonly pullRequest: number | null;
}

export interface ListedProject<Group> {
  readonly group: Group;
  readonly state: ListedState;
  /** What the user can act on or wait for. Null when nothing runs. */
  readonly line: string | null;
  /** The project's one Project chat, once the user has started it. */
  readonly projectChat: EnvironmentThreadShell | null;
  readonly helpers: ReadonlyArray<ListedChat>;
  readonly chats: ReadonlyArray<ListedChat>;
}

export const chatActivityAt = (thread: EnvironmentThreadShell) =>
  Date.parse(thread.lastActivityAt ?? thread.updatedAt);

function listedChat(thread: EnvironmentThreadShell, now: number): ListedChat {
  const { state } = chatHelper(thread);
  if (state === "approval" || state === "question")
    return { thread, state: "waiting", pullRequest: null };
  if (state === "working") return { thread, state, pullRequest: null };
  // An old failure nobody acted on must not hold a project at the top for good.
  if (state === "failed" && now - chatActivityAt(thread) < DAY_MS)
    return { thread, state, pullRequest: null };
  const open = visibleThreadPullRequests(thread.pullRequests).find(
    (link) => link.snapshot?.state === "open",
  );
  return open
    ? { thread, state: "review", pullRequest: open.number }
    : { thread, state: "idle", pullRequest: null };
}

export type ChatRowState =
  | "needsYou"
  | "failed"
  | "limited"
  | "working"
  | "waiting"
  | "done"
  | "seen"
  | "none";

/** What a chat row says. A finished chat says Done until the user opens it, then shows a check. */
export function chatRowState(
  thread: EnvironmentThreadShell,
  lastVisitedAt: string | undefined,
): ChatRowState {
  const status = resolveSidebarThreadStatus(thread);
  if (status === "approval" || status === "input") return "needsYou";
  if (status !== "ready") return status;
  if (thread.latestRun?.status !== "completed" || !thread.latestRun.completedAt) return "none";
  return hasUnseenCompletion({ ...thread, lastVisitedAt }) ? "done" : "seen";
}

const ORDER: Record<ListedState, number> = {
  waiting: 0,
  failed: 1,
  working: 2,
  review: 3,
  idle: 4,
};
const byState = (a: ListedChat, b: ListedChat) =>
  ORDER[a.state] - ORDER[b.state] || chatActivityAt(b.thread) - chatActivityAt(a.thread);
const byActivity = (a: ListedChat, b: ListedChat) =>
  chatActivityAt(b.thread) - chatActivityAt(a.thread);

function projectState(
  chats: ReadonlyArray<ListedChat>,
): Pick<ListedProject<never>, "state" | "line"> {
  const count = (state: ListedState) => chats.filter((chat) => chat.state === state).length;
  const waiting = count("waiting");
  const failed = count("failed");
  const working = count("working");
  const review = count("review");
  if (waiting > 0) return { state: "waiting", line: `${waiting} waiting on you` };
  if (failed > 0) return { state: "failed", line: `${failed} stopped with an error` };
  if (working > 0) return { state: "working", line: `${working} working` };
  if (review > 0) return { state: "review", line: `${review} ready for review` };
  return { state: "idle", line: null };
}

/**
 * The sidebar with projects first: each project with its helpers and the user's own chats, then the
 * chats that belong to no project. A project that waits on the user comes first; the others keep the
 * order they came in, which is the sort the user picked.
 */
export function buildProjectList<
  Group extends { readonly memberProjects: ReadonlyArray<{ environmentId: string; id: string }> },
>(input: {
  readonly groups: ReadonlyArray<Group>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  /** Machines with the Project chat switch on. */
  readonly projectChatOn: (environmentId: string) => boolean;
  /** Chats the user put away: archived by age, or snoozed. */
  readonly isAway: (thread: EnvironmentThreadShell) => boolean;
  readonly now: number;
}): { readonly projects: ListedProject<Group>[]; readonly loose: ListedChat[] } {
  const byProject = new Map<string, EnvironmentThreadShell[]>();
  for (const thread of input.threads) {
    if (thread.archivedAt !== null) continue;
    const key = `${thread.environmentId}:${thread.projectId}`;
    const list = byProject.get(key);
    if (list) list.push(thread);
    else byProject.set(key, [thread]);
  }

  const projects = input.groups.map((group): ListedProject<Group> => {
    const threads = group.memberProjects.flatMap((member) => {
      const key = `${member.environmentId}:${member.id}`;
      const list = byProject.get(key) ?? [];
      byProject.delete(key);
      return list;
    });
    const projectChat =
      threads.find((thread) => thread.projectChat && input.projectChatOn(thread.environmentId)) ??
      null;
    const helpers: ListedChat[] = [];
    const chats: ListedChat[] = [];
    for (const thread of threads) {
      if (thread === projectChat) continue;
      if (thread.lineage.relationshipToParent === "subagent") {
        // A helper of one of the user's own chats stays inside that chat, as it does today.
        if (projectChat !== null && thread.lineage.rootThreadId === projectChat.id)
          helpers.push(listedChat(thread, input.now));
      } else if (!input.isAway(thread)) {
        chats.push(listedChat(thread, input.now));
      }
    }
    helpers.sort(byState);
    return {
      group,
      ...projectState([
        ...(projectChat ? [listedChat(projectChat, input.now)] : []),
        ...helpers,
        ...chats,
      ]),
      projectChat,
      helpers,
      chats: chats.sort(byActivity),
    };
  });

  const rank = (project: ListedProject<Group>) => (project.state === "waiting" ? 0 : 1);
  return {
    projects: projects.toSorted((a, b) => rank(a) - rank(b)),
    loose: [...byProject.values()]
      .flat()
      .filter(
        (thread) => thread.lineage.relationshipToParent !== "subagent" && !input.isAway(thread),
      )
      .map((thread) => listedChat(thread, input.now))
      .sort(byActivity),
  };
}

/** The folder a new chat of this project starts in: on a machine with the switch on, if any. */
export function projectHome(
  group: SidebarProjectSnapshot,
  configs: ReadonlyMap<EnvironmentId, Pick<ServerConfig, "settings">>,
): Pick<SidebarProjectSnapshot, "environmentId" | "id"> {
  return (
    group.memberProjects.find(
      (member) => configs.get(member.environmentId)?.settings.projectChatEnabled === true,
    ) ?? group
  );
}
