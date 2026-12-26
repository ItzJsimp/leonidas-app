import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import type { ThreadContextRecord, UserInputQuestion } from "@t3tools/contracts";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { formatThreadLink } from "@t3tools/shared/threadLinks";

import { collectInlineContextIds } from "./lib/composerContextReferences";

export function projectPendingUserInputAnswer(
  answer: unknown,
  threadContexts: ReadonlyArray<ThreadContextRecord>,
) {
  if (typeof answer !== "string" || threadContexts.length === 0) return answer;
  const recordsById = new Map(threadContexts.map((record) => [record.contextId, record]));
  return replaceComposerContextReferences(answer, (reference) => {
    const record = reference.kind === "thread" ? recordsById.get(reference.contextId) : undefined;
    return record ? formatThreadLink(record.threadId, reference.label) : reference.source;
  });
}

// Question drafts retain deleted chip records for undo; only transfer referenced records.
export function threadContextsReferencedByAnswer(
  answer: string,
  threadContexts: ReadonlyArray<ThreadContextRecord>,
) {
  const referencedIds = new Set(collectInlineContextIds(answer));
  return threadContexts.filter((record) => referencedIds.has(record.contextId));
}

export interface PendingUserInputDraftAnswer {
  selectedOptionValues?: string[];
  customAnswer?: string;
  skipped?: boolean;
  attachmentCount?: number;
  attachmentsBlocked?: boolean;
}

export interface PendingUserInputAnswerBreakdown {
  readonly answered: number;
  readonly skipped: number;
  readonly unanswered: number;
  readonly firstUnansweredIndex: number;
}

export interface PendingUserInputProgress {
  questionIndex: number;
  activeQuestion: UserInputQuestion | null;
  activeDraft: PendingUserInputDraftAnswer | undefined;
  selectedOptionValues: string[];
  customAnswer: string;
  resolvedAnswer: string | string[] | null;
  usingCustomAnswer: boolean;
  isSkipped: boolean;
  answeredQuestionCount: number;
  answeredNonSkippedCount: number;
  skippedQuestionCount: number;
  isLastQuestion: boolean;
  isComplete: boolean;
  canAdvance: boolean;
}

function normalizeDraftAnswer(value: string | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeSelectedOptionValues(value: string[] | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  // Provider option IDs must stay unchanged, including whitespace.
  return Array.from(new Set(value.filter((entry) => typeof entry === "string")));
}

export const SKIPPED_ANSWER =
  "Skipped: the user chose not to answer. Use your best judgment and continue.";
export const MESSAGE_INSTEAD_ANSWER =
  "Skipped: the user sent a message instead of an answer. Read that message next and follow it.";

export function isPendingUserInputDraftSkipped(
  draft: PendingUserInputDraftAnswer | undefined,
): boolean {
  if (!draft) return false;
  if (draft.skipped === true) return true;
  return (
    normalizeSelectedOptionValues(draft.selectedOptionValues).length === 0 &&
    draft.customAnswer === SKIPPED_ANSWER
  );
}

export function buildSkippedPendingUserInputDraftAnswer(): PendingUserInputDraftAnswer {
  return { skipped: true, customAnswer: "" };
}

export function resolvePendingUserInputAnswer(
  question: UserInputQuestion,
  draft: PendingUserInputDraftAnswer | undefined,
): string | string[] | null {
  if (draft?.attachmentsBlocked) return null;
  if (draft?.skipped === true) return SKIPPED_ANSWER;
  const customAnswer =
    question.allowCustomAnswer === false
      ? null
      : question.initialAnswer !== undefined
        ? (draft?.customAnswer ?? null)
        : normalizeDraftAnswer(draft?.customAnswer);
  const selectedOptionValues = normalizeSelectedOptionValues(draft?.selectedOptionValues).filter(
    (value) => question.options.some((option) => (option.value ?? option.label) === value),
  );
  // Prefilled literal answers send the editor text exactly as written.
  if (question.initialAnswer !== undefined && customAnswer !== null) {
    return customAnswer;
  }
  // Options go out exactly as the provider named them. Text typed beside them is context.
  if (question.multiSelect && selectedOptionValues.length > 0) return selectedOptionValues;
  return (
    selectedOptionValues[0] ??
    customAnswer ??
    (question.allowCustomAnswer !== false && (draft?.attachmentCount ?? 0) > 0 ? "" : null)
  );
}

function joinTypedText(
  questions: ReadonlyArray<UserInputQuestion>,
  textFor: (question: UserInputQuestion) => string | null,
): string {
  return questions
    .flatMap((question) => {
      const text = textFor(question);
      if (text === null) return [];
      return [questions.length > 1 ? `${question.header}: ${text}` : text];
    })
    .join("\n");
}

/** Text typed beside a picked option. It travels with the answers and never replaces them. */
export function buildPendingUserInputContext(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): string {
  return joinTypedText(questions, (question) => {
    const draft = draftAnswers[question.id];
    if (question.initialAnswer !== undefined || draft?.skipped) return null;
    const answersWithOption =
      question.allowCustomAnswer === false ||
      normalizeSelectedOptionValues(draft?.selectedOptionValues).length > 0;
    return answersWithOption ? normalizeDraftAnswer(draft?.customAnswer) : null;
  });
}

/** Everything the user typed on a question card, kept when a message skips the card. */
export function collectPendingUserInputTypedText(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): string {
  return joinTypedText(questions, (question) => {
    const text = draftAnswers[question.id]?.customAnswer;
    return text === question.initialAnswer ? null : normalizeDraftAnswer(text);
  });
}

export function setPendingUserInputCustomAnswer(
  draft: PendingUserInputDraftAnswer | undefined,
  customAnswer: string,
  question?: Pick<UserInputQuestion, "initialAnswer">,
): PendingUserInputDraftAnswer {
  const selectedOptionValues =
    question?.initialAnswer !== undefined
      ? undefined
      : normalizeSelectedOptionValues(draft?.selectedOptionValues);

  return {
    customAnswer,
    ...(selectedOptionValues && selectedOptionValues.length > 0 ? { selectedOptionValues } : {}),
  };
}

export function togglePendingUserInputOptionSelection(
  question: UserInputQuestion,
  draft: PendingUserInputDraftAnswer | undefined,
  optionValue: string,
): PendingUserInputDraftAnswer {
  if (question.multiSelect) {
    const selectedOptionValues = normalizeSelectedOptionValues(draft?.selectedOptionValues);
    const nextSelectedOptionValues = selectedOptionValues.includes(optionValue)
      ? selectedOptionValues.filter((value) => value !== optionValue)
      : [...selectedOptionValues, optionValue];

    return {
      customAnswer: draft?.customAnswer ?? "",
      ...(nextSelectedOptionValues.length > 0
        ? { selectedOptionValues: nextSelectedOptionValues }
        : {}),
    };
  }

  const alreadySelected = normalizeSelectedOptionValues(draft?.selectedOptionValues).includes(
    optionValue,
  );
  return {
    customAnswer: draft?.customAnswer ?? "",
    ...(alreadySelected ? {} : { selectedOptionValues: [optionValue] }),
  };
}

/** Answers every question with a skip notice, so the agent continues on its own judgment. */
export function buildSkippedPendingUserInputAnswers(
  questions: ReadonlyArray<UserInputQuestion>,
  notice: string = SKIPPED_ANSWER,
): Record<string, string> {
  return Object.fromEntries(questions.map((question) => [question.id, notice]));
}

export function buildPendingUserInputAnswers(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): Record<string, string | string[]> | null {
  const answers: Record<string, string | string[]> = {};

  for (const question of questions) {
    const answer = resolvePendingUserInputAnswer(question, draftAnswers[question.id]);
    if (answer === null) {
      return null;
    }
    answers[question.id] = answer;
  }

  return answers;
}

export function countPendingUserInputAnswerBreakdown(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): PendingUserInputAnswerBreakdown {
  let answered = 0;
  let skipped = 0;
  let unanswered = 0;
  let firstUnansweredIndex = -1;

  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    if (!question) continue;
    const draft = draftAnswers[question.id];
    const resolved = resolvePendingUserInputAnswer(question, draft);
    if (resolved === null) {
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
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): number {
  const breakdown = countPendingUserInputAnswerBreakdown(questions, draftAnswers);
  return breakdown.answered + breakdown.skipped;
}

export function findFirstUnansweredPendingUserInputQuestionIndex(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): number {
  const unansweredIndex = questions.findIndex(
    (question) => resolvePendingUserInputAnswer(question, draftAnswers[question.id]) === null,
  );

  return unansweredIndex === -1 ? Math.max(questions.length - 1, 0) : unansweredIndex;
}

export function derivePendingUserInputProgress(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
  questionIndex: number,
): PendingUserInputProgress {
  const normalizedQuestionIndex =
    questions.length === 0 ? 0 : Math.max(0, Math.min(questionIndex, questions.length - 1));
  const activeQuestion = questions[normalizedQuestionIndex] ?? null;
  const activeDraft = activeQuestion ? draftAnswers[activeQuestion.id] : undefined;
  const resolvedAnswer = activeQuestion
    ? resolvePendingUserInputAnswer(activeQuestion, activeDraft)
    : null;
  const customAnswer =
    activeQuestion?.allowCustomAnswer === false ? "" : (activeDraft?.customAnswer ?? "");
  const breakdown = countPendingUserInputAnswerBreakdown(questions, draftAnswers);
  const answeredQuestionCount = breakdown.answered + breakdown.skipped;
  const isLastQuestion =
    questions.length === 0 ? true : normalizedQuestionIndex >= questions.length - 1;

  return {
    questionIndex: normalizedQuestionIndex,
    activeQuestion,
    activeDraft,
    selectedOptionValues: normalizeSelectedOptionValues(activeDraft?.selectedOptionValues),
    customAnswer,
    resolvedAnswer,
    usingCustomAnswer:
      (activeQuestion?.initialAnswer !== undefined ? customAnswer : customAnswer.trim()).length > 0,
    isSkipped: isPendingUserInputDraftSkipped(activeDraft),
    answeredQuestionCount,
    answeredNonSkippedCount: breakdown.answered,
    skippedQuestionCount: breakdown.skipped,
    isLastQuestion,
    isComplete: buildPendingUserInputAnswers(questions, draftAnswers) !== null,
    canAdvance: resolvedAnswer !== null,
  };
}

export function carryDisplacedCustomAnswerIntoPrompt(
  prompt: string,
  customAnswer: string | undefined,
): string {
  const displaced = customAnswer?.trim() ?? "";
  if (displaced.length === 0) {
    return prompt;
  }
  if (prompt.trim().length === 0) {
    return displaced;
  }
  return `${prompt.trimEnd()}${DISPLACED_ANSWER_SEPARATOR}${displaced}`;
}

export function pendingUserInputRequestKey(
  environmentId: string,
  threadId: string | null,
  requestId: string | undefined,
): string {
  return JSON.stringify([environmentId, threadId, requestId]);
}

/** Drops a thread's drafts for requests that are no longer pending. Unchanged input is returned as is. */
export function pruneResolvedUserInputDrafts<T>(
  draftsByRequestKey: Record<string, T>,
  environmentId: string,
  threadId: string,
  pendingRequestIds: ReadonlyArray<string>,
): Record<string, T> {
  const threadPrefix = JSON.stringify([environmentId, threadId]).slice(0, -1);
  const pendingKeys = new Set(
    pendingRequestIds.map((requestId) =>
      pendingUserInputRequestKey(environmentId, threadId, requestId),
    ),
  );
  const retained = Object.entries(draftsByRequestKey).filter(
    ([key]) => !key.startsWith(threadPrefix) || pendingKeys.has(key),
  );
  return retained.length === Object.keys(draftsByRequestKey).length
    ? draftsByRequestKey
    : Object.fromEntries(retained);
}

/** Identifies an explicitly recommended option value without falling back to option 0. */
export function resolveExplicitRecommendedPendingUserInputOptionValue(
  question: UserInputQuestion,
): string | null {
  if (question.options.length === 0) {
    return null;
  }
  const explicitlyFlagged = question.options.find(
    (option) =>
      "recommended" in option &&
      (option as { readonly recommended?: boolean }).recommended === true,
  );
  if (explicitlyFlagged) {
    return explicitlyFlagged.value ?? explicitlyFlagged.label;
  }
  const presented = deriveUserQuestionPresentation(question);
  const presentedRecommended = presented.options.find((option) => option.recommended);
  return presentedRecommended ? presentedRecommended.value : null;
}

/** Identifies the recommended option value (explicit flag, "(Recommended)" suffix, or option 0 fallback). */
export function resolveRecommendedPendingUserInputOptionValue(
  question: UserInputQuestion,
): string | null {
  const explicit = resolveExplicitRecommendedPendingUserInputOptionValue(question);
  if (explicit !== null) {
    return explicit;
  }
  const firstOption = question.options[0];
  return firstOption ? (firstOption.value ?? firstOption.label) : null;
}

export function buildRecommendedPendingUserInputDraftAnswer(
  question: UserInputQuestion,
): PendingUserInputDraftAnswer {
  const recommendedValue = resolveRecommendedPendingUserInputOptionValue(question);
  if (recommendedValue !== null) {
    return {
      selectedOptionValues: [recommendedValue],
      customAnswer: "",
    };
  }
  return { customAnswer: SKIPPED_ANSWER };
}

export function applyRecommendedToUnansweredPendingUserInputDrafts(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): Record<string, PendingUserInputDraftAnswer> {
  const next: Record<string, PendingUserInputDraftAnswer> = { ...draftAnswers };
  for (const question of questions) {
    if (resolvePendingUserInputAnswer(question, next[question.id]) !== null) {
      continue;
    }
    next[question.id] = buildRecommendedPendingUserInputDraftAnswer(question);
  }
  return next;
}

export function buildRecommendedPendingUserInputAnswers(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
): Record<string, string | string[]> | null {
  return buildPendingUserInputAnswers(
    questions,
    applyRecommendedToUnansweredPendingUserInputDrafts(questions, draftAnswers),
  );
}

/** Finds the next unanswered question index after fromIndex (wrapping around), or null if all are answered. */
export function findNextUnansweredPendingUserInputQuestionIndex(
  questions: ReadonlyArray<UserInputQuestion>,
  draftAnswers: Record<string, PendingUserInputDraftAnswer>,
  fromIndex: number,
): number | null {
  if (questions.length === 0) {
    return null;
  }
  const start = Math.max(0, Math.min(fromIndex, questions.length - 1));
  for (let offset = 1; offset <= questions.length; offset += 1) {
    const candidateIndex = (start + offset) % questions.length;
    const candidate = questions[candidateIndex];
    if (
      candidate &&
      resolvePendingUserInputAnswer(candidate, draftAnswers[candidate.id]) === null
    ) {
      return candidateIndex;
    }
  }
  return null;
}

const DISPLACED_ANSWER_SEPARATOR = "\n\n";
