import { AuthOrchestrationOperateScope, type ProjectIconOverride } from "@t3tools/contracts";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  mapAtomCommandResult,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";

import { useComposerDraftStore } from "~/composerDraftStore";
import { releaseProjectDraftUploads } from "~/lib/composerDraftUploads";
import { userErrorToastFields } from "~/lib/userErrorToast";
import type { SidebarProjectGroupMember } from "~/sidebarProjectGrouping";
import { readThreadShells, waitForProjectRemoval } from "~/state/entities";
import { useEnvironments } from "~/state/environments";
import { projectEnvironment } from "~/state/projects";
import { readEnvironmentScope } from "~/state/session";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { stackedThreadToast, toastManager } from "../ui/toast";

type Members = ReadonlyArray<SidebarProjectGroupMember>;

export type ProjectChange = Partial<{
  title: string;
  workspaceRoot: string;
  shareFolder: boolean;
  startIn: string | null;
  faviconPath: string | null;
  projectIcon: ProjectIconOverride | null;
}>;

function reportFailure(title: string, result: AtomCommandResult<void, unknown>) {
  if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      ...userErrorToastFields(squashAtomCommandFailure(result)),
    }),
  );
}

/** Reports the first project this connection may not change. False when it may change all. */
export function reportProjectAccessDenied(members: Members, failureTitle: string): boolean {
  const denied = members.find(
    (member) => !readEnvironmentScope(member.environmentId, AuthOrchestrationOperateScope),
  );
  if (!denied) return false;
  reportFailure(
    failureTitle,
    AsyncResult.failure<void, Error>(
      Cause.fail(
        new Error(
          `This connection cannot change projects in ${denied.environmentLabel ?? "this computer"}.`,
        ),
      ),
    ),
  );
  return true;
}

/** Changes and deletes projects. Each command runs on every given project and reports a failure. */
export function useProjectCommands() {
  const { environments } = useEnvironments();
  const updateProject = useOrchestrationCommand(projectEnvironment.update, {
    reportFailure: false,
  });
  const deleteProject = useOrchestrationCommand(projectEnvironment.delete, {
    reportFailure: false,
  });

  const update = async (members: Members, change: ProjectChange, failureTitle: string) => {
    if (reportProjectAccessDenied(members, failureTitle)) return;
    const unavailable = members.find((member) => {
      const environment = environments.find(
        (candidate) => candidate.environmentId === member.environmentId,
      );
      return environment?.connection.phase !== "connected" || !environment.serverConfig;
    });
    if (unavailable) {
      const label = unavailable.environmentLabel ?? "the selected environment";
      reportFailure(
        failureTitle,
        AsyncResult.failure(Cause.fail(new Error(`Connect ${label} and try again.`))),
      );
      return;
    }
    for (const member of members) {
      if (reportProjectAccessDenied([member], failureTitle)) return;
      const result = mapAtomCommandResult(
        await updateProject({
          environmentId: member.environmentId,
          input: { projectId: member.id, ...change },
        }),
        () => undefined,
      );
      if (result._tag === "Failure") {
        reportFailure(
          members.length > 1
            ? `${failureTitle} on ${member.environmentLabel ?? "the current computer"}`
            : failureTitle,
          result,
        );
        return;
      }
    }
  };

  const rename = async (members: Members, nextTitle: string) => {
    const title = nextTitle.trim();
    if (!title) {
      toastManager.add({
        type: "warning",
        title: "The project name cannot be empty. Type a name.",
      });
      return;
    }
    if (members.every((member) => member.title === title)) return;
    await update(members, { title }, "Could not rename the project");
  };

  /** Deletes the projects with their chats and drafts. True when all of them are gone. */
  const remove = async (members: Members): Promise<boolean> => {
    const failureTitle = "Could not delete the project";
    if (reportProjectAccessDenied(members, failureTitle)) return false;
    const draftStore = useComposerDraftStore.getState();
    for (const member of members) {
      if (reportProjectAccessDenied([member], failureTitle)) return false;
      const memberThreads = readThreadShells().filter(
        (thread) => thread.environmentId === member.environmentId && thread.projectId === member.id,
      );
      const result = mapAtomCommandResult(
        await deleteProject({
          environmentId: member.environmentId,
          input: { projectId: member.id, force: true },
        }),
        () => undefined,
      );
      if (result._tag === "Failure") {
        reportFailure(`Could not delete "${member.title}"`, result);
        return false;
      }
      const projectRef = scopeProjectRef(member.environmentId, member.id);
      await waitForProjectRemoval(projectRef);
      releaseProjectDraftUploads(
        projectRef,
        memberThreads.map((thread) => scopeThreadRef(thread.environmentId, thread.id)),
      );
      const projectDraftThread = draftStore.getDraftThreadByProjectRef(projectRef);
      if (projectDraftThread) draftStore.clearDraftThread(projectDraftThread.draftId);
      draftStore.clearProjectDraftThreadId(projectRef);
    }
    return true;
  };

  return { update, rename, remove };
}
