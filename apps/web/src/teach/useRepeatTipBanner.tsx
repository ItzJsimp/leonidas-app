import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ModelSelection, ProjectId } from "@t3tools/contracts";
import { LightbulbIcon } from "lucide-react";
import { useRef } from "react";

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

import { tipKind, tipMayShow } from "./repeatTip.logic";
import { useRepeatTipStore } from "./repeatTipStore";
import { useTipHoldStore } from "./tipHold";

const MAX_TITLE = 60;

const TIP_COPY = {
  question: {
    title: "Want this ready each morning?",
    description: "You asked this on 3 days.",
    yes: "Yes, do it",
  },
  message: {
    title: "Save this as a skill?",
    description: "You sent this 3 times. Save it as a skill, then type / to run it in one step.",
    yes: "Got it",
  },
  start: {
    title: "Save this task as a skill?",
    description: "You did this task by hand 3 times. Save it as a skill, then type / to run it.",
    yes: "Got it",
  },
  files: {
    title: "Keep these files in your project?",
    description:
      "You attached them 3 times. Put them in your project folder, and the AI can read them any time.",
    yes: "Got it",
  },
} as const;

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
  const show = tipMayShow({
    pending: pending !== null,
    typing,
    held,
    paused: profile?.paused === true,
  });
  const kind = pending ? tipKind(pending.words) : "question";

  if (!show || !pending || !projectId || !modelSelection) return null;
  // The message, task and files tips teach a faster way in words. Nothing is set up for the user.
  const gotIt = () => {
    sendUsageEvent("tip_accepted");
    useRepeatTipStore.getState().answer(pending.words);
  };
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
  const copy = TIP_COPY[kind];
  return {
    id: `repeat-tip:${pending.words.join("-")}`,
    variant: "info",
    icon: <LightbulbIcon />,
    title: copy.title,
    description: copy.description,
    actions: (
      <>
        <Button size="xs" onClick={kind === "question" ? () => void accept() : gotIt}>
          {copy.yes}
        </Button>
        <Button size="xs" variant="ghost" onClick={refuse}>
          Not now
        </Button>
      </>
    ),
  };
}
