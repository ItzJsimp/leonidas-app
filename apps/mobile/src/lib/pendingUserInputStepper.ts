import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";

import {
  buildPendingUserInputAnswers,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "../../lib/threadActivity";

export interface UserInputSubmitOptions {
  readonly answers?: Record<string, string | ReadonlyArray<string>>;
  readonly additionalContext?: string;
}

export interface UserInputSubmitPayload {
  readonly answers: Record<string, string | ReadonlyArray<string>>;
  readonly additionalContext?: string;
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

export function countAnsweredPendingUserInputQuestions(
  questions: ReadonlyArray<ThreadUserInputQuestion>,
  drafts: Record<string, PendingUserInputDraftAnswer>,
): number {
  let count = 0;
  for (const question of questions) {
    if (isPendingUserInputQuestionAnswered(question, drafts[question.id])) {
      count += 1;
    }
  }
  return count;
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

  return {
    ...preserveDraftAttachments(draft),
    customAnswer: draft?.customAnswer ?? "",
    selectedOptionValues: [matched.value ?? matched.label],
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

  const allAnsweredBeforeAction = areAllPendingUserInputQuestionsAnswered(
    input.questions,
    input.drafts,
  );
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

  if (question.multiSelect || input.customInputOpen) {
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
  if (nextUnansweredIndex !== -1) {
    return {
      kind: "advance",
      nextIndex: nextUnansweredIndex,
      nextDrafts,
      answers,
    };
  }

  const paused = shouldPauseAutoSubmit({
    isMultiSelect: false,
    customInputOpen: input.customInputOpen,
    contextExpanded: input.contextExpanded,
    additionalContext: input.additionalContext,
    allAnsweredBeforeAction,
    canAutoSubmit: input.canAutoSubmit,
    hasCompleteAnswers: answers !== null,
  });

  if (!paused && answers !== null) {
    return {
      kind: "auto-submit",
      nextIndex: safeIndex,
      nextDrafts,
      answers,
      selectedOptionValue: nextQuestionDraft.selectedOptionValues?.[0] ?? input.optionValue,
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

  const recommendedValue = getRecommendedOptionValue(question);
  if (recommendedValue === null) {
    return null;
  }

  const allAnsweredBeforeAction = areAllPendingUserInputQuestionsAnswered(
    input.questions,
    input.drafts,
  );
  const nextDrafts: Record<string, PendingUserInputDraftAnswer> = {
    ...input.drafts,
    [question.id]: {
      ...preserveDraftAttachments(input.drafts[question.id]),
      selectedOptionValues: [recommendedValue],
      customAnswer: "",
    },
  };
  const answers = buildPendingUserInputAnswers(input.questions, nextDrafts);
  const nextUnansweredIndex = findNextUnansweredQuestionIndex(
    input.questions,
    nextDrafts,
    safeIndex,
  );

  if (nextUnansweredIndex !== -1) {
    return {
      kind: "advance",
      nextIndex: nextUnansweredIndex,
      nextDrafts,
      answers,
    };
  }

  if (allAnsweredBeforeAction && safeIndex + 1 < input.questions.length) {
    return {
      kind: "advance",
      nextIndex: safeIndex + 1,
      nextDrafts,
      answers,
    };
  }

  const paused = shouldPauseAutoSubmit({
    isMultiSelect: false,
    customInputOpen: input.customInputOpen,
    contextExpanded: input.contextExpanded,
    additionalContext: input.additionalContext,
    allAnsweredBeforeAction,
    canAutoSubmit: input.canAutoSubmit,
    hasCompleteAnswers: answers !== null,
  });

  if (!paused && answers !== null) {
    return {
      kind: "auto-submit",
      nextIndex: safeIndex,
      nextDrafts,
      answers,
      selectedOptionValue: recommendedValue,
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
  readonly kind: "next" | "submit";
  readonly label: string;
  readonly enabled: boolean;
}

export function derivePendingUserInputPrimaryAction(input: {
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
  const requiresExplicitAdvance =
    Boolean(input.activeQuestion.multiSelect) || input.customInputVisible;
  if (input.activeQuestionAnswered && input.nextUnansweredIndex !== -1 && requiresExplicitAdvance) {
    return {
      kind: "next",
      label: "Next",
      enabled: !input.responseDisabled && !input.isAutoSubmitting,
    };
  }
  if (input.hasCompleteAnswers) {
    return {
      kind: "submit",
      label: "Submit answers",
      enabled: input.canOperateThread && !input.responseDisabled && !input.isAutoSubmitting,
    };
  }
  if (requiresExplicitAdvance || !input.canOperateThread) {
    const hasOtherUnanswered = input.questionCount > 1 && input.nextUnansweredIndex !== -1;
    return {
      kind: hasOtherUnanswered ? "next" : "submit",
      label: hasOtherUnanswered ? "Next" : "Submit answers",
      enabled: false,
    };
  }
  return null;
}
