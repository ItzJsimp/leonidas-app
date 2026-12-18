import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";

import {
  buildPendingUserInputAnswers,
  isPendingUserInputDraftSkipped,
  type PendingUserInputDraftAnswer,
  togglePendingUserInputOptionSelection,
} from "./threadActivity";

export const USER_INPUT_AUTO_ADVANCE_DELAY_MS = 150;
export const USER_INPUT_STEP_CHANGE_GUARD_MS = 300;
export const USER_INPUT_AUTO_SUBMIT_DELAY_MS = 150;

export interface UserInputSubmitPayload {
  readonly answers: Record<string, string | ReadonlyArray<string>>;
  readonly additionalContext?: string;
}

export interface UserInputSubmitOptions {
  readonly answers?: Record<string, string | ReadonlyArray<string>>;
  readonly additionalContext?: string;
}

export interface PendingUserInputAnswerBreakdown {
  readonly answered: number;
  readonly skipped: number;
  readonly unanswered: number;
  readonly firstUnansweredIndex: number;
}

export type PendingUserInputStepTransition =
  | {
      readonly kind: "stay";
      readonly nextIndex: number;
      readonly nextDrafts: Record<string, PendingUserInputDraftAnswer>;
      readonly answers: Record<string, string | ReadonlyArray<string>> | null;
    }
  | {
      readonly kind: "advance";
      readonly nextIndex: number;
      readonly nextDrafts: Record<string, PendingUserInputDraftAnswer>;
      readonly answers: Record<string, string | ReadonlyArray<string>> | null;
    }
  | {
      readonly kind: "auto-submit";
      readonly nextIndex: number;
      readonly nextDrafts: Record<string, PendingUserInputDraftAnswer>;
      readonly answers: Record<string, string | ReadonlyArray<string>>;
      readonly selectedOptionValue: string;
    };

export interface UseRecommendedAnswersResult {
  readonly nextDrafts: Record<string, PendingUserInputDraftAnswer>;
  readonly answers: Record<string, string | ReadonlyArray<string>>;
  readonly filledQuestionIds: ReadonlyArray<string>;
}

export function clampPendingUserInputStepIndex(index: number, questionCount: number): number {
  if (questionCount <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(index, questionCount - 1));
}

export function normalizePendingUserInputAdditionalContext(
  value: string | undefined,
): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export function buildPendingUserInputSubmitPayload(
  answers: Record<string, string | ReadonlyArray<string>> | null,
  additionalContext: string | undefined,
): UserInputSubmitPayload | null {
  if (!answers) {
    return null;
  }
  const normalizedContext = normalizePendingUserInputAdditionalContext(additionalContext);
  return {
    answers,
    ...(normalizedContext ? { additionalContext: normalizedContext } : {}),
  };
}

export function buildPendingUserInputSendLabel(
  total: number,
  answered: number,
  skipped: number,
): string {
  if (answered === 0) {
    return "Send skipped";
  }
  if (total === 1 && skipped === 0) {
    return "Send answer";
  }
  const answerPart = `Send ${answered} ${answered === 1 ? "answer" : "answers"}`;
  return skipped > 0 ? `${answerPart} · ${skipped} skipped` : answerPart;
}

export function getRecommendedOptionValue(question: ThreadUserInputQuestion): string | null {
  const presentation = deriveUserQuestionPresentation(question);
  if (presentation.options.length === 0) {
    return null;
  }
  const explicitIndex = question.options.findIndex(
    (option) => (option as { readonly recommended?: boolean }).recommended === true,
  );
  if (explicitIndex >= 0) {
    return presentation.options[explicitIndex]?.value ?? null;
  }
  const recommended = presentation.options.find((option) => option.recommended);
  return recommended?.value ?? presentation.options[0]?.value ?? null;
}

export function isPendingUserInputQuestionAnswered(
  question: ThreadUserInputQuestion,
  draft: PendingUserInputDraftAnswer | undefined,
): boolean {
  return buildPendingUserInputAnswers([question], draft ? { [question.id]: draft } : {}) !== null;
}

export function countPendingUserInputAnswerBreakdown(
  questions: ReadonlyArray<ThreadUserInputQuestion>,
  drafts: Record<string, PendingUserInputDraftAnswer>,
): PendingUserInputAnswerBreakdown {
  let answered = 0;
  let skipped = 0;
  let unanswered = 0;
  let firstUnansweredIndex = -1;

  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    if (!question) continue;
    const draft = drafts[question.id];
    const resolved = isPendingUserInputQuestionAnswered(question, draft);
    if (!resolved) {
      unanswered += 1;
      if (firstUnansweredIndex === -1) {
        firstUnansweredIndex = index;
      }
    } else if (isPendingUserInputDraftSkipped(draft)) {
      skipped += 1;
    } else {
      answered += 1;
    }
  }

  return { answered, skipped, unanswered, firstUnansweredIndex };
}

export function countAnsweredPendingUserInputQuestions(
  questions: ReadonlyArray<ThreadUserInputQuestion>,
  drafts: Record<string, PendingUserInputDraftAnswer>,
): number {
  const breakdown = countPendingUserInputAnswerBreakdown(questions, drafts);
  return breakdown.answered + breakdown.skipped;
}

export function areAllPendingUserInputQuestionsAnswered(
  questions: ReadonlyArray<ThreadUserInputQuestion>,
  drafts: Record<string, PendingUserInputDraftAnswer>,
): boolean {
  return (
    questions.length > 0 &&
    questions.every((question) => isPendingUserInputQuestionAnswered(question, drafts[question.id]))
  );
}

export function findNextUnansweredQuestionIndex(
  questions: ReadonlyArray<ThreadUserInputQuestion>,
  drafts: Record<string, PendingUserInputDraftAnswer>,
  fromIndex: number,
): number {
  if (questions.length === 0) {
    return -1;
  }
  const start = clampPendingUserInputStepIndex(fromIndex, questions.length);
  for (let offset = 1; offset < questions.length; offset += 1) {
    const candidateIndex = (start + offset) % questions.length;
    const candidate = questions[candidateIndex];
    if (candidate && !isPendingUserInputQuestionAnswered(candidate, drafts[candidate.id])) {
      return candidateIndex;
    }
  }
  return -1;
}

export function isCustomAnswerInputVisible(input: {
  readonly question: ThreadUserInputQuestion;
  readonly draft: PendingUserInputDraftAnswer | undefined;
  readonly explicitlyOpen: boolean;
}): boolean {
  if (input.question.allowCustomAnswer === false) {
    return false;
  }
  if (input.question.options.length === 0 || input.question.initialAnswer !== undefined) {
    return true;
  }
  if (input.explicitlyOpen) {
    return true;
  }
  if ((input.draft?.customAnswer ?? "").trim().length > 0) {
    return true;
  }
  if ((input.draft?.attachmentCount ?? 0) > 0) {
    return true;
  }
  return false;
}

export function shouldPauseAutoSubmit(input: {
  readonly isMultiSelect: boolean;
  readonly customInputOpen: boolean;
  readonly contextExpanded: boolean;
  readonly additionalContext: string;
  readonly allAnsweredBeforeAction: boolean;
  readonly canAutoSubmit: boolean;
  readonly hasCompleteAnswers: boolean;
}): boolean {
  if (!input.canAutoSubmit || !input.hasCompleteAnswers) {
    return true;
  }
  if (input.isMultiSelect) {
    return true;
  }
  if (input.customInputOpen) {
    return true;
  }
  if (
    input.contextExpanded ||
    normalizePendingUserInputAdditionalContext(input.additionalContext) !== undefined
  ) {
    return true;
  }
  if (input.allAnsweredBeforeAction) {
    return true;
  }
  return false;
}

function preserveDraftAttachments(
  draft: PendingUserInputDraftAnswer | undefined,
): Pick<PendingUserInputDraftAnswer, "attachmentCount" | "attachmentsBlocked"> {
  return {
    ...(draft?.attachmentCount !== undefined ? { attachmentCount: draft.attachmentCount } : {}),
    ...(draft?.attachmentsBlocked !== undefined
      ? { attachmentsBlocked: draft.attachmentsBlocked }
      : {}),
  };
}

export function selectPendingUserInputOptionDraft(
  question: ThreadUserInputQuestion,
  draft: PendingUserInputDraftAnswer | undefined,
  optionValue: string,
): PendingUserInputDraftAnswer {
  if (question.multiSelect) {
    return {
      ...preserveDraftAttachments(draft),
      ...togglePendingUserInputOptionSelection(question, draft, optionValue),
    };
  }

  const matched = question.options.find(
    (option) => (option.value ?? option.label) === optionValue || option.label === optionValue,
  );
  if (!matched) {
    return draft ?? {};
  }

  const resolvedValue = matched.value ?? matched.label;
  const alreadySelected = (draft?.selectedOptionValues ?? []).includes(resolvedValue);
  if (alreadySelected) {
    // Reversible toggle-deselect so the user is never trapped in final-step Note mode.
    return {
      ...preserveDraftAttachments(draft),
      customAnswer: "",
    };
  }

  return {
    ...preserveDraftAttachments(draft),
    customAnswer: "",
    selectedOptionValues: [resolvedValue],
  };
}

export function resolveOptionSelectionTransition(input: {
  readonly questions: ReadonlyArray<ThreadUserInputQuestion>;
  readonly drafts: Record<string, PendingUserInputDraftAnswer>;
  readonly activeIndex: number;
  readonly optionValue: string;
  readonly customInputOpen: boolean;
  readonly contextExpanded: boolean;
  readonly additionalContext: string;
  readonly canAutoSubmit: boolean;
}): PendingUserInputStepTransition {
  const safeIndex = clampPendingUserInputStepIndex(input.activeIndex, input.questions.length);
  const question = input.questions[safeIndex];
  if (!question) {
    return {
      kind: "stay",
      nextIndex: safeIndex,
      nextDrafts: input.drafts,
      answers: buildPendingUserInputAnswers(input.questions, input.drafts),
    };
  }

  const nextQuestionDraft = selectPendingUserInputOptionDraft(
    question,
    input.drafts[question.id],
    input.optionValue,
  );
  const nextDrafts: Record<string, PendingUserInputDraftAnswer> = {
    ...input.drafts,
    [question.id]: nextQuestionDraft,
  };
  const answers = buildPendingUserInputAnswers(input.questions, nextDrafts);
  const isLastStep = safeIndex >= input.questions.length - 1;
  const deselected = (nextQuestionDraft.selectedOptionValues?.length ?? 0) === 0;

  // Multi-select, toggle-deselect, or final step: stay in place (explicit Send on final step).
  if (question.multiSelect || deselected || isLastStep) {
    return {
      kind: "stay",
      nextIndex: safeIndex,
      nextDrafts,
      answers,
    };
  }

  const nextUnansweredIndex = findNextUnansweredQuestionIndex(
    input.questions,
    nextDrafts,
    safeIndex,
  );
  if (nextUnansweredIndex !== -1 && nextUnansweredIndex !== safeIndex) {
    return {
      kind: "advance",
      nextIndex: nextUnansweredIndex,
      nextDrafts,
      answers,
    };
  }

  return {
    kind: "stay",
    nextIndex: safeIndex,
    nextDrafts,
    answers,
  };
}

export function resolveSkipQuestionTransition(input: {
  readonly questions: ReadonlyArray<ThreadUserInputQuestion>;
  readonly drafts: Record<string, PendingUserInputDraftAnswer>;
  readonly activeIndex: number;
  readonly customInputOpen: boolean;
  readonly contextExpanded: boolean;
  readonly additionalContext: string;
  readonly canAutoSubmit: boolean;
}): PendingUserInputStepTransition | null {
  const safeIndex = clampPendingUserInputStepIndex(input.activeIndex, input.questions.length);
  const question = input.questions[safeIndex];
  if (!question) {
    return null;
  }

  // Honest Skip: explicitly mark the question as skipped instead of silently picking Option A.
  const nextDrafts: Record<string, PendingUserInputDraftAnswer> = {
    ...input.drafts,
    [question.id]: {
      ...preserveDraftAttachments(input.drafts[question.id]),
      skipped: true,
      customAnswer: "",
    },
  };
  const answers = buildPendingUserInputAnswers(input.questions, nextDrafts);
  const isLastStep = safeIndex >= input.questions.length - 1;

  if (!isLastStep) {
    const nextUnansweredIndex = findNextUnansweredQuestionIndex(
      input.questions,
      nextDrafts,
      safeIndex,
    );
    const targetIndex =
      nextUnansweredIndex !== -1
        ? nextUnansweredIndex
        : Math.min(safeIndex + 1, input.questions.length - 1);
    return {
      kind: "advance",
      nextIndex: targetIndex,
      nextDrafts,
      answers,
    };
  }

  return {
    kind: "stay",
    nextIndex: safeIndex,
    nextDrafts,
    answers,
  };
}

export function resolveUseRecommendedAnswers(
  questions: ReadonlyArray<ThreadUserInputQuestion>,
  drafts: Record<string, PendingUserInputDraftAnswer>,
): UseRecommendedAnswersResult | null {
  if (questions.length === 0) {
    return null;
  }

  const nextDrafts: Record<string, PendingUserInputDraftAnswer> = { ...drafts };
  const filledQuestionIds: string[] = [];

  for (const question of questions) {
    if (isPendingUserInputQuestionAnswered(question, drafts[question.id])) {
      continue;
    }
    const recommendedValue = getRecommendedOptionValue(question);
    if (recommendedValue === null) {
      return null;
    }
    nextDrafts[question.id] = {
      ...preserveDraftAttachments(drafts[question.id]),
      selectedOptionValues: [recommendedValue],
      customAnswer: "",
    };
    filledQuestionIds.push(question.id);
  }

  if (filledQuestionIds.length === 0) {
    return null;
  }

  const answers = buildPendingUserInputAnswers(questions, nextDrafts);
  if (!answers) {
    return null;
  }

  return {
    nextDrafts,
    answers,
    filledQuestionIds,
  };
}

export interface PendingUserInputPrimaryAction {
  readonly kind: "next" | "review-missing" | "submit";
  readonly label: string;
  readonly enabled: boolean;
  readonly targetIndex?: number;
}

export function derivePendingUserInputPrimaryAction(input: {
  readonly questions?: ReadonlyArray<ThreadUserInputQuestion>;
  readonly drafts?: Record<string, PendingUserInputDraftAnswer>;
  readonly activeIndex?: number;
  readonly activeQuestion: ThreadUserInputQuestion | undefined;
  readonly questionCount: number;
  readonly activeQuestionAnswered: boolean;
  readonly nextUnansweredIndex: number;
  readonly customInputVisible: boolean;
  readonly hasCompleteAnswers: boolean;
  readonly canOperateThread: boolean;
  readonly responseDisabled: boolean;
  readonly isAutoSubmitting: boolean;
}): PendingUserInputPrimaryAction | null {
  if (!input.activeQuestion) {
    return null;
  }
  const activeIndex = input.activeIndex ?? 0;
  const isLastStep = input.questionCount <= 1 || activeIndex >= input.questionCount - 1;
  const breakdown =
    input.questions && input.drafts
      ? countPendingUserInputAnswerBreakdown(input.questions, input.drafts)
      : {
          answered: input.hasCompleteAnswers
            ? input.questionCount
            : input.activeQuestionAnswered
              ? 1
              : 0,
          skipped: 0,
          unanswered: input.hasCompleteAnswers ? 0 : 1,
          firstUnansweredIndex: input.nextUnansweredIndex,
        };

  if (isLastStep && input.activeQuestionAnswered) {
    if (input.questions && input.drafts) {
      let missingBeforeCount = 0;
      let firstMissingBeforeIndex = -1;
      for (let i = 0; i < input.questions.length - 1; i += 1) {
        const q = input.questions[i];
        if (q && !isPendingUserInputQuestionAnswered(q, input.drafts[q.id])) {
          missingBeforeCount += 1;
          if (firstMissingBeforeIndex === -1) {
            firstMissingBeforeIndex = i;
          }
        }
      }
      if (missingBeforeCount > 0) {
        return {
          kind: "review-missing",
          label: `Review ${missingBeforeCount} unanswered`,
          targetIndex: firstMissingBeforeIndex,
          enabled: !input.responseDisabled && !input.isAutoSubmitting,
        };
      }
    }
    if (input.hasCompleteAnswers) {
      return {
        kind: "submit",
        label: buildPendingUserInputSendLabel(
          input.questionCount,
          breakdown.answered,
          breakdown.skipped,
        ),
        enabled: input.canOperateThread && !input.responseDisabled && !input.isAutoSubmitting,
      };
    }
  }

  if (input.hasCompleteAnswers) {
    return {
      kind: "submit",
      label: buildPendingUserInputSendLabel(
        input.questionCount,
        breakdown.answered,
        breakdown.skipped,
      ),
      enabled: input.canOperateThread && !input.responseDisabled && !input.isAutoSubmitting,
    };
  }

  const activeDraft = input.drafts?.[input.activeQuestion.id];
  const hasCustomDraft = (activeDraft?.customAnswer ?? "").trim().length > 0;
  const hasMultiSelection =
    Boolean(input.activeQuestion.multiSelect) &&
    ((activeDraft?.selectedOptionValues?.length ?? 0) > 0 || input.activeQuestionAnswered);

  if (
    !isLastStep &&
    input.nextUnansweredIndex !== -1 &&
    (hasCustomDraft ||
      hasMultiSelection ||
      (input.activeQuestionAnswered && input.customInputVisible))
  ) {
    return {
      kind: "next",
      label: "Next",
      enabled: !input.responseDisabled && !input.isAutoSubmitting,
    };
  }

  return null;
}
