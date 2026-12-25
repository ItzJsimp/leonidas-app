import type { ThreadPendingApproval } from "@t3tools/client-runtime/state/thread-requests";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import type {
  ProviderApprovalDecision,
  ProviderApprovalOption,
  ProviderRequestKind,
} from "@t3tools/contracts";

import { SKIPPED_ANSWER } from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";

export const ALLOW_TITLE: Record<ProviderRequestKind, string> = {
  command: "Allow this command?",
  "file-read": "Allow it to read this?",
  "file-change": "Allow this file change?",
  "mcp-elicitation": "Allow this tool?",
  permission: "Allow this?",
};

const LEADS_TO: Record<ProviderApprovalDecision, string> = {
  accept: "The helper does this once and carries on.",
  acceptForSession: "The helper also stops asking for requests like this in its chat.",
  acceptAlways: "Later chats can also do this without asking.",
  decline: "The helper does not do this. It gets your no and decides what to do next.",
  cancel: "The helper does not do this, and its reply can stop here.",
};

/** The words the providers send for the plain choices. Their other labels say more, so they stay. */
const PLAIN_LABEL: Record<string, string> = {
  Approve: "Allow",
  Decline: "Deny",
  Cancel: "Cancel request",
};

const DEFAULT_OPTIONS: ReadonlyArray<ProviderApprovalOption> = [
  { decision: "accept", label: "Allow" },
  { decision: "decline", label: "Deny" },
  { decision: "acceptForSession", label: "Always allow in this helper's chat" },
  { decision: "cancel", label: "Cancel request" },
];

export interface PermissionChoice {
  readonly decision: ProviderApprovalDecision;
  readonly label: string;
  readonly leadsTo: string;
  /** The AI service's own warning. It must stay in view. */
  readonly warning: string | undefined;
}

/** Allow and Deny first. Wider or rarer answers wait behind "More choices". */
export function permissionChoices(approval: Pick<ThreadPendingApproval, "options">): {
  readonly main: ReadonlyArray<PermissionChoice>;
  readonly more: ReadonlyArray<PermissionChoice>;
} {
  const choices = (approval.options ?? DEFAULT_OPTIONS).map(({ decision, label, warning }) => ({
    decision,
    label: PLAIN_LABEL[label] ?? label,
    leadsTo: LEADS_TO[decision],
    warning,
  }));
  const pick = (decision: ProviderApprovalDecision) =>
    choices.filter((choice) => choice.decision === decision);
  const main = [...pick("accept"), ...pick("decline")];
  const more = choices.filter((choice) => !main.includes(choice));
  // A provider that offers no plain yes or no: show everything it does offer.
  return main.length < 2 ? { main: [...main, ...more], more: [] } : { main, more };
}

/** The chosen answers in the words the user saw, for the one line left after answering. */
export function answerText(
  questions: PendingUserInput["questions"],
  answers: Record<string, string | string[]>,
): string {
  return questions
    .flatMap((question) => {
      const { options } = deriveUserQuestionPresentation(question);
      return [answers[question.id] ?? []].flat().map((answer) => {
        if (answer === SKIPPED_ANSWER) return "Skipped";
        return options.find((option) => option.value === answer)?.label ?? answer;
      });
    })
    .join(", ");
}
