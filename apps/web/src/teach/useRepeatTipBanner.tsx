import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ModelSelection, ProjectId } from "@t3tools/contracts";
import { LightbulbIcon } from "lucide-react";
import { useMemo, useRef } from "react";

import { scheduledJobInput } from "~/components/automations/readyJobs.logic";
import type { ComposerBannerStackItem } from "~/components/chat/ComposerBannerStack";
import { Button } from "~/components/ui/button";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { type ComposerThreadTarget, useComposerDraftStore } from "~/composerDraftStore";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { sendUsageEvent } from "~/lib/usageAnalytics/sendUsageEvent";
import { userErrorToastFields } from "~/lib/userErrorToast";
import { useGuidanceProfile } from "~/onboarding/useGuidanceProfile";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

import { useRepeatTipStore } from "./repeatTipStore";
import { useTipHoldStore } from "./tipHold";

const MAX_TITLE = 60;

/**
 * The right-time tip in a chat, or null. It waits while the user types, while another teaching
 * window is open, and while guidance is paused.
 */
export function useRepeatTipBanner(chat: {
  readonly threadKey: string | null;
  readonly draftTarget: ComposerThreadTarget;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
  readonly modelSelection: ModelSelection | null;
}): ComposerBannerStackItem | null {
  const pending = useRepeatTipStore((state) =>
    state.pending?.threadKey === chat.threadKey ? state.pending : null,
  );
  // Read only while a tip waits, so typing never re-renders the chat without one.
  const typing = useComposerDraftStore(
    (store) =>
      pending !== null && (store.getComposerDraft(chat.draftTarget)?.prompt ?? "").trim() !== "",
  );
  const held = useTipHoldStore((state) => state.holds > 0);
  const [profile] = useGuidanceProfile(chat.environmentId);
  const settings = useEnvironmentSettings(chat.environmentId);
  const upsert = useAtomCommand(serverEnvironment.upsertScheduledTask, {
    label: "tip job turn on",
    reportFailure: false,
  });
  const saving = useRef(false);
  const { environmentId, projectId, modelSelection } = chat;
  const runtimeMode = settings.defaultRuntimeMode;
  const show = pending !== null && !typing && !held && profile?.paused !== true;

  return useMemo(() => {
    if (!show || !pending || !projectId || !modelSelection) return null;
    const accept = async () => {
      if (saving.current) return;
      saving.current = true;
      const { question } = pending;
      const result = await upsert({
        environmentId,
        input: scheduledJobInput({
          title: question.length > MAX_TITLE ? `${question.slice(0, MAX_TITLE - 3)}...` : question,
          prompt: question,
          schedule: { type: "fixed_time", timeOfDay: "08:00" },
          projectId,
          modelSelection,
          runtimeMode,
        }),
      });
      saving.current = false;
      if (result._tag === "Failure") {
        if (!isAtomCommandInterrupted(result)) {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not set it up",
              ...userErrorToastFields(squashAtomCommandFailure(result)),
            }),
          );
        }
        return;
      }
      sendUsageEvent("tip_accepted");
      useRepeatTipStore.getState().answer(pending.words);
      toastManager.add({
        type: "success",
        title: "Done. It runs each day at 8:00 AM.",
        description: "You can change it in Automations.",
      });
    };
    const refuse = () => {
      sendUsageEvent("tip_refused");
      useRepeatTipStore.getState().answer(pending.words);
    };
    return {
      id: `repeat-tip:${pending.words.join("-")}`,
      variant: "info",
      icon: <LightbulbIcon />,
      title: "Want this ready each day at 8:00 AM?",
      description: "You asked this on 3 days. I can have the answer ready for you each morning.",
      actions: (
        <>
          <Button size="xs" onClick={() => void accept()}>
            Yes, do it
          </Button>
          <Button size="xs" variant="ghost" onClick={refuse}>
            Not now
          </Button>
        </>
      ),
    };
  }, [show, pending, environmentId, projectId, modelSelection, runtimeMode, upsert]);
}
