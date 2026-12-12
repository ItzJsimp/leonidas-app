import { useAtomValue } from "@effect/atom-react";
import { DEFAULT_RUNTIME_MODE, type ThreadId } from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";

import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useComposerDraftStore } from "~/composerDraftStore";
import { primaryServerProvidersAtom } from "~/state/server";
import { useProjects } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { agentThreadId, findAiosProject, homeModelSelection, homeThreadId } from "./homeChat.logic";

/**
 * The chat for one agent on the profile, or the lead chat when `agent` is null. Each chat has a
 * fixed id, so a second click opens the same chat.
 */
export function useProfileThread(agent: string | null) {
  const { environmentId, active, scopeReady } = useActiveAiosWorkspace();
  const projects = useProjects();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const createThread = useOrchestrationCommand(threadEnvironment.create, { reportFailure: false });
  const updateMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const key = agent ?? "home";
  const label = agent ?? "Main chat";
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [ready, setReady] = useState<{ key: string; id: ThreadId } | null>(null);
  const started = useRef<string | null>(null);

  const project =
    environmentId === null || !active
      ? null
      : findAiosProject(
          projects.filter((candidate) => candidate.environmentId === environmentId),
          active.root,
        );
  const noModel = project !== null && providers.length > 0 && !hasConnectedModel(providers);

  useEffect(() => {
    if (environmentId === null || project === null || started.current === key) return;
    started.current = key;
    const chatId = agent === null ? homeThreadId(project.id) : agentThreadId(project.id, agent);
    void (async () => {
      // A create call for a thread that exists fails. That is the normal case after the first visit.
      const { stickyActiveProvider, stickyModelSelectionByProvider } =
        useComposerDraftStore.getState();
      const modelSelection = homeModelSelection({
        lastUsed: stickyActiveProvider
          ? (stickyModelSelectionByProvider[stickyActiveProvider] ?? null)
          : null,
        projectDefault: project.defaultModelSelection ?? null,
        providers,
      });
      if (modelSelection !== null) {
        await createThread({
          environmentId,
          input: {
            threadId: chatId,
            projectId: project.id,
            title: label,
            modelSelection,
            runtimeMode: DEFAULT_RUNTIME_MODE,
            interactionMode: "default",
            branch: null,
            worktreePath: null,
          },
        });
      }
      const marked = await updateMetadata({
        environmentId,
        input:
          agent === null
            ? { threadId: chatId, role: "home" }
            : { threadId: chatId, attachedSubagent: agent },
      });
      if (marked._tag !== "Success") {
        started.current = null;
        setError({
          key,
          message: `${label} could not open. Check that an AI account is connected, then try again.`,
        });
        return;
      }
      setReady({ key, id: chatId });
    })();
  }, [environmentId, project, providers, createThread, updateMetadata, agent, key, label]);

  const threadId = ready?.key === key ? ready.id : null;
  const message =
    (error?.key === key ? error.message : null) ??
    (scopeReady && (!active || project === null)
      ? "Add your AIOS folder as a project, then open Agents again."
      : noModel
        ? "Connect an AI account in Settings, then open Agents again."
        : null);

  return { environmentId, threadId, message };
}

const hasConnectedModel = (providers: ReadonlyArray<{ enabled: boolean; installed: boolean }>) =>
  providers.some((provider) => provider.enabled && provider.installed);
