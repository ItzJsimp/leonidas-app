import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { newProjectId } from "~/lib/utils";
import { aiosProjectScaffold } from "~/state/aiosWorkspaces";
import { waitForProject } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";

/**
 * Copies the project template into `<AIOS>/projects/<slug>`, adds that folder as a project and
 * opens a chat in it with `firstMessage` ready to send. Resolves to what went wrong, or null.
 */
export function useMakeAiosProject() {
  // A retry after the folder was made reuses it, so the template is never copied twice.
  const [madeRoot, setMadeRoot] = useState<string | null>(null);
  const scaffold = useAtomCommand(aiosProjectScaffold, { reportFailure: false });
  const createProject = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const handleNewThread = useNewThreadHandler();
  const setPrompt = useComposerDraftStore((store) => store.setPrompt);

  const make = async (input: {
    readonly environmentId: EnvironmentId;
    readonly root: string;
    readonly title: string;
    readonly purpose: string;
    readonly firstMessage: string;
  }): Promise<string | null> => {
    const { environmentId, title } = input;
    let folder = madeRoot;
    if (folder === null) {
      const made = await scaffold({
        environmentId,
        input: { root: input.root, name: title, purpose: input.purpose },
      });
      if (made._tag !== "Success") {
        return "Could not make the project folder. Check that your AIOS folder can be written to.";
      }
      folder = made.value.root;
      setMadeRoot(folder);
    }
    const projectId = newProjectId();
    const created = await createProject({
      environmentId,
      input: {
        projectId,
        title,
        workspaceRoot: folder,
        createWorkspaceRootIfMissing: false,
        defaultModelSelection: null,
      },
    });
    if (created._tag !== "Success") {
      return "The folder is ready, but the app could not add it. Press Create project to try again.";
    }
    const projectRef = scopeProjectRef(environmentId, projectId);
    // Drafts key off the project's stored path, so wait for it to reach the store first.
    const project = await waitForProject(projectRef).catch(() => null);
    const draft = project === null ? null : await handleNewThread(projectRef).catch(() => null);
    if (draft !== null) setPrompt(draft.draftId, input.firstMessage);
    return null;
  };
  return { madeRoot, make };
}
