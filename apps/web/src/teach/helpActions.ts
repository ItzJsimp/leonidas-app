// Everything Help needs from the app. The panel's browser test replaces this one module.
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { HelpAskInput, HelpAskResult, ThreadId } from "@t3tools/contracts";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";

import { clipTitle } from "~/components/twoState/safeText";
import { useAiosHome } from "~/components/twoState/useTwoStateData";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { useOnboardingChat } from "~/onboarding/useOnboardingChat";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams, resolveThreadRouteTarget } from "~/threadRoutes";

import { helpAsk } from "./helpState";
import { useTourStore } from "./tourStore";

export type PlanResult =
  | { readonly ok: true; readonly threadId: ThreadId }
  | { readonly ok: false; readonly noAi: boolean; readonly message: string };

export function useHelpLocation() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const onChat = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params) !== null,
  });
  return { pathname, onChat };
}

export function useHelpActions() {
  const primary = usePrimaryEnvironmentId();
  const ask = useAtomCommand(helpAsk, { reportFailure: false });
  const workspace = useActiveAiosWorkspace();
  const environmentId = workspace.environmentId;
  const root = useAiosHome().data?.root ?? null;
  const { ensureFolderProject, startChat, defaultSelection } = useOnboardingChat(
    environmentId ?? undefined,
  );
  const { defaultProjectRef } = useHandleNewThread();
  const picked = useComposerDraftStore((store) =>
    store.stickyActiveProvider
      ? (store.stickyModelSelectionByProvider[store.stickyActiveProvider] ?? null)
      : null,
  );
  const navigate = useNavigate();

  return {
    askFree: async (input: HelpAskInput): Promise<HelpAskResult> => {
      const failed = { status: "failed", answer: null } as const;
      if (!primary) return failed;
      const result = await ask({ environmentId: primary, input });
      return result._tag === "Success" ? result.value : failed;
    },
    /** Starts one chat on the user's own AI. It asks before it runs anything. */
    askPlan: async (question: string, prompt: string): Promise<PlanResult> => {
      const fail = (message: string, noAi = false) => ({ ok: false, noAi, message }) as const;
      if (defaultSelection === null && picked === null) return fail("Connect an AI first.", true);
      const fallback =
        defaultProjectRef?.environmentId === environmentId ? defaultProjectRef.projectId : null;
      const project =
        root !== null
          ? await ensureFolderProject(root)
          : fallback !== null
            ? ({ ok: true, projectId: fallback } as const)
            : fail("Add a project first, then try again.");
      if (!project.ok) return fail(project.message);
      const chat = await startChat({
        projectId: project.projectId,
        title: clipTitle(question, 60),
        prompt,
        runtimeMode: "approval-required",
        ...(picked ? { modelSelection: picked } : {}),
      });
      return chat.ok ? chat : fail(chat.message);
    },
    openChat: (threadId: ThreadId) => {
      if (!environmentId) return;
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
      });
    },
    openSettings: (to: "/settings/providers" | "/settings/models") => void navigate({ to }),
    /** Runs the first-launch tour again. */
    startTour: () => useTourStore.getState().start(),
  };
}
