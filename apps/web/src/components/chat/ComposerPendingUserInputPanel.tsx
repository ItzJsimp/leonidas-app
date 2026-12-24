import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import type { RuntimeRequestId } from "@t3tools/contracts";
import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  PencilIcon,
} from "lucide-react";
import {
  memo,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  buildPendingUserInputAnswers,
  buildSkippedPendingUserInputDraftAnswer,
  countPendingUserInputAnswerBreakdown,
  derivePendingUserInputProgress,
  findNextUnansweredPendingUserInputQuestionIndex,
  isPendingUserInputDraftSkipped,
  type PendingUserInputDraftAnswer,
  resolvePendingUserInputAnswer,
  togglePendingUserInputOptionSelection,
} from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";
import { cn } from "~/lib/utils";

const AUTO_ADVANCE_DELAY_MS = 150;
const STEP_CHANGE_GUARD_MS = 300;
const MAX_TEXTAREA_HEIGHT_PX = 84;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function currentTimeMs(): number {
  return Date.now();
}

function isWithinStepChangeGuard(lastStepChangeAt: number): boolean {
  return lastStepChangeAt > 0 && Date.now() - lastStepChangeAt < STEP_CHANGE_GUARD_MS;
}

function buildSendLabel(total: number, answered: number, skipped: number): string {
  if (answered === 0) {
    return "Send skipped";
  }
  if (total === 1 && skipped === 0) {
    return "Send answer";
  }
  const answerPart = `Send ${answered} ${answered === 1 ? "answer" : "answers"}`;
  return skipped > 0 ? `${answerPart} · ${skipped} skipped` : answerPart;
}

function summarizeDraftForReview(
  question: PendingUserInput["questions"][number],
  draft: PendingUserInputDraftAnswer | undefined,
): { text: string; muted: boolean } {
  if (isPendingUserInputDraftSkipped(draft)) {
    return { text: "Skipped", muted: true };
  }
  const resolved = resolvePendingUserInputAnswer(question, draft);
  if (resolved === null) {
    return { text: "Unanswered", muted: true };
  }
  const presentation = deriveUserQuestionPresentation(question);
  const labelForValue = (val: string) =>
    presentation.options.find((opt) => opt.value === val)?.label ?? val;
  if (Array.isArray(resolved)) {
    return { text: resolved.map(labelForValue).join(", "), muted: false };
  }
  return { text: labelForValue(resolved), muted: false };
}

export interface ComposerPendingUserInputPanelProps {
  pendingUserInputs: PendingUserInput[];
  cacheNote?: string | null | undefined;
  disabled?: boolean | undefined;
  respondingRequestIds: ReadonlyArray<RuntimeRequestId>;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  additionalContext?: string | undefined;
  collapsed?: boolean | undefined;
  onCollapsedChange?: ((collapsed: boolean) => void) | undefined;
  merged?: boolean | undefined;
  voiceSlot?: ReactNode | undefined;
  submitError?: string | null | undefined;
  onClearSubmitError?: (() => void) | undefined;
  onToggleOption: (questionId: string, optionValue: string) => void;
  onChangeCustomAnswer?: ((questionId: string, value: string) => void) | undefined;
  onChangeAdditionalContext?: ((value: string) => void) | undefined;
  onSelectQuestionIndex?: ((index: number) => void) | undefined;
  onSkipQuestion?: ((questionId: string, optionValue: string | null) => void) | undefined;
  onSubmit?: ((answersOverride?: Record<string, string | string[]>) => void) | undefined;
  onAdvance: () => void;
  onDismiss: (requestId: RuntimeRequestId) => void;
}

export const ComposerPendingUserInputPanel = memo(function ComposerPendingUserInputPanel(
  props: ComposerPendingUserInputPanelProps,
) {
  const activePrompt = props.pendingUserInputs[0];
  if (!activePrompt) return null;

  return (
    <ComposerPendingUserInputCard
      key={activePrompt.requestId}
      prompt={activePrompt}
      cacheNote={props.cacheNote ?? null}
      disabled={props.disabled ?? false}
      isResponding={props.respondingRequestIds.includes(activePrompt.requestId)}
      answers={props.answers}
      questionIndex={props.questionIndex}
      additionalContext={props.additionalContext}
      controlledCollapsed={props.collapsed}
      onCollapsedChange={props.onCollapsedChange}
      merged={props.merged ?? false}
      voiceSlot={props.voiceSlot}
      submitError={props.submitError ?? null}
      onClearSubmitError={props.onClearSubmitError}
      onToggleOption={props.onToggleOption}
      onChangeCustomAnswer={props.onChangeCustomAnswer}
      onChangeAdditionalContext={props.onChangeAdditionalContext}
      onSelectQuestionIndex={props.onSelectQuestionIndex}
      onSkipQuestion={props.onSkipQuestion}
      onSubmit={props.onSubmit}
      onAdvance={props.onAdvance}
      onDismiss={props.onDismiss}
    />
  );
});

const ComposerPendingUserInputCard = memo(function ComposerPendingUserInputCard({
  prompt,
  cacheNote,
  disabled,
  isResponding,
  answers,
  questionIndex,
  additionalContext: controlledAdditionalContext,
  controlledCollapsed,
  onCollapsedChange,
  merged,
  voiceSlot,
  submitError,
  onClearSubmitError,
  onToggleOption,
  onChangeCustomAnswer,
  onChangeAdditionalContext,
  onSelectQuestionIndex,
  onSkipQuestion,
  onSubmit,
  onAdvance,
  onDismiss,
}: {
  prompt: PendingUserInput;
  cacheNote: string | null;
  disabled: boolean;
  isResponding: boolean;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  additionalContext: string | undefined;
  controlledCollapsed: boolean | undefined;
  onCollapsedChange: ((collapsed: boolean) => void) | undefined;
  merged: boolean;
  voiceSlot: ReactNode;
  submitError: string | null;
  onClearSubmitError: (() => void) | undefined;
  onToggleOption: (questionId: string, optionValue: string) => void;
  onChangeCustomAnswer: ((questionId: string, value: string) => void) | undefined;
  onChangeAdditionalContext: ((value: string) => void) | undefined;
  onSelectQuestionIndex: ((index: number) => void) | undefined;
  onSkipQuestion: ((questionId: string, optionValue: string | null) => void) | undefined;
  onSubmit: ((answersOverride?: Record<string, string | string[]>) => void) | undefined;
  onAdvance: () => void;
  onDismiss: (requestId: RuntimeRequestId) => void;
}) {
  const promptHeadingId = useId();
  const canRespond = prompt.responseCapability !== "not_resumable";
  const responseDisabled = disabled || isResponding || !canRespond;
  const totalQuestions = prompt.questions.length;
  const isMultiQuestion = totalQuestions > 1;
  const progress = derivePendingUserInputProgress(prompt.questions, answers, questionIndex);
  const breakdown = countPendingUserInputAnswerBreakdown(prompt.questions, answers);
  const activeQuestion = progress.activeQuestion;
  const presentation = activeQuestion ? deriveUserQuestionPresentation(activeQuestion) : null;

  const autoAdvanceTimerRef = useRef<number | null>(null);
  const optionListRef = useRef<HTMLDivElement | null>(null);
  const promptHeadingRef = useRef<HTMLParagraphElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastStepChangeAtRef = useRef<number>(-1);
  const shouldFocusPromptOnNextStepRef = useRef<boolean>(false);

  const onAdvanceRef = useRef(onAdvance);
  const onSelectQuestionIndexRef = useRef(onSelectQuestionIndex);
  const onSubmitRef = useRef(onSubmit);

  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(false);
  const isCollapsed = controlledCollapsed ?? uncontrolledCollapsed;

  const [optimisticSingleSelect, setOptimisticSingleSelect] = useState<{
    questionId: string;
    optionValue: string;
  } | null>(null);
  const [localAdditionalContext, setLocalAdditionalContext] = useState("");
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const liveAnnouncement = activeQuestion
    ? isMultiQuestion
      ? `Question ${progress.questionIndex + 1} of ${totalQuestions}: ${activeQuestion.header || "Question"}`
      : activeQuestion.header || "Question"
    : "";
  const [showScrollFade, setShowScrollFade] = useState(false);

  const effectiveAdditionalContext = controlledAdditionalContext ?? localAdditionalContext;

  const isNoteMode =
    activeQuestion !== null &&
    (activeQuestion.allowCustomAnswer === false ||
      (progress.isLastQuestion &&
        !activeQuestion.multiSelect &&
        activeQuestion.initialAnswer === undefined &&
        activeQuestion.options.length > 0 &&
        progress.selectedOptionValues.length > 0));

  const composerValue = isNoteMode ? effectiveAdditionalContext : progress.customAnswer;
  const isTypingInComposer = composerValue.trim().length > 0;

  useEffect(() => {
    onAdvanceRef.current = onAdvance;
    onSelectQuestionIndexRef.current = onSelectQuestionIndex;
    onSubmitRef.current = onSubmit;
  }, [onAdvance, onSelectQuestionIndex, onSubmit]);

  const clearAutoAdvance = () => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  };

  useEffect(() => {
    const cancel = () => {
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
    if (disabled || isResponding || isCollapsed || activeQuestion?.id === undefined) {
      cancel();
    }
    return cancel;
  }, [activeQuestion?.id, disabled, isCollapsed, isResponding]);

  useEffect(() => {
    if (progress.questionIndex < 0) {
      return;
    }
    if (lastStepChangeAtRef.current === -1) {
      lastStepChangeAtRef.current = 0;
      return;
    }
    lastStepChangeAtRef.current = currentTimeMs();
    if (shouldFocusPromptOnNextStepRef.current) {
      shouldFocusPromptOnNextStepRef.current = false;
      promptHeadingRef.current?.focus();
    }
  }, [progress.questionIndex]);

  useLayoutEffect(() => {
    const el = composerInputRef.current;
    if (isCollapsed || !el || activeQuestion?.initialAnswer !== undefined) return;
    if (composerValue.length === 0) {
      el.style.height = "20px";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(MAX_TEXTAREA_HEIGHT_PX, Math.max(20, el.scrollHeight))}px`;
  }, [activeQuestion?.initialAnswer, composerValue, isCollapsed]);

  const syncScrollFade = () => {
    const el = optionListRef.current;
    if (!el) {
      setShowScrollFade(false);
      return;
    }
    const overflows = el.scrollHeight > el.clientHeight + 2;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
    setShowScrollFade(overflows && !atBottom);
  };

  const optionCount = presentation?.options.length ?? 0;
  useLayoutEffect(() => {
    const el = optionListRef.current;
    if (isCollapsed || !activeQuestion?.id || optionCount === 0 || !el) {
      setShowScrollFade(false);
      return;
    }
    const overflows = el.scrollHeight > el.clientHeight + 2;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
    setShowScrollFade(overflows && !atBottom);
  }, [activeQuestion?.id, isCollapsed, optionCount]);

  const setCollapsed = (next: boolean) => {
    clearAutoAdvance();
    if (next) {
      setIsReviewOpen(false);
    }
    if (onCollapsedChange) {
      onCollapsedChange(next);
    } else {
      setUncontrolledCollapsed(next);
    }
  };

  const navigateToQuestionIndex = (nextIndex: number, focusPrompt = true) => {
    clearAutoAdvance();
    setOptimisticSingleSelect(null);
    setIsReviewOpen(false);
    const clamped = Math.max(0, Math.min(nextIndex, totalQuestions - 1));
    if (clamped !== progress.questionIndex) {
      shouldFocusPromptOnNextStepRef.current = focusPrompt;
      lastStepChangeAtRef.current = currentTimeMs();
    }
    if (onSelectQuestionIndexRef.current) {
      onSelectQuestionIndexRef.current(clamped);
    } else if (clamped > progress.questionIndex) {
      onAdvanceRef.current();
    }
  };

  const handleSubmitAll = (draftAnswersOverride?: Record<string, PendingUserInputDraftAnswer>) => {
    if (responseDisabled) return;
    clearAutoAdvance();
    const targetAnswers = draftAnswersOverride ?? answers;
    const targetBreakdown = countPendingUserInputAnswerBreakdown(prompt.questions, targetAnswers);
    if (targetBreakdown.firstUnansweredIndex !== -1) {
      navigateToQuestionIndex(targetBreakdown.firstUnansweredIndex, true);
      return;
    }
    const resolved = buildPendingUserInputAnswers(prompt.questions, targetAnswers);
    if (!resolved) return;
    onClearSubmitError?.();
    if (onSubmitRef.current) {
      onSubmitRef.current(resolved);
    } else {
      onAdvanceRef.current();
    }
  };

  const handleOptionSelection = (
    questionId: string,
    optionValue: string,
    event?: MouseEvent<HTMLButtonElement>,
  ) => {
    if (responseDisabled || !activeQuestion) return;
    if (event && event.detail > 1) return;
    if (isWithinStepChangeGuard(lastStepChangeAtRef.current)) return;
    clearAutoAdvance();
    onClearSubmitError?.();

    if (activeQuestion.multiSelect) {
      onToggleOption(questionId, optionValue);
      return;
    }

    // Clicking the already-selected option clears it (reversible Q3 Note mode).
    if (progress.selectedOptionValues.includes(optionValue)) {
      setOptimisticSingleSelect(null);
      onToggleOption(questionId, optionValue);
      return;
    }

    const nextDraft = togglePendingUserInputOptionSelection(
      activeQuestion,
      answers[questionId],
      optionValue,
    );
    const normalizedDraft =
      activeQuestion.initialAnswer === undefined &&
      (nextDraft.selectedOptionValues?.length ?? 0) > 0
        ? { ...nextDraft, customAnswer: "" }
        : nextDraft;
    const nextDraftAnswers: Record<string, PendingUserInputDraftAnswer> = {
      ...answers,
      [questionId]: normalizedDraft,
    };

    setOptimisticSingleSelect({ questionId, optionValue });
    onToggleOption(questionId, optionValue);

    // Final step (including 1-of-1): select in place for explicit Send + optional Note.
    if (progress.isLastQuestion) {
      return;
    }

    const nextUnansweredIndex = findNextUnansweredPendingUserInputQuestionIndex(
      prompt.questions,
      nextDraftAnswers,
      progress.questionIndex,
    );
    if (nextUnansweredIndex === null || nextUnansweredIndex === progress.questionIndex) {
      return;
    }
    const targetIndex = nextUnansweredIndex;
    const delay = prefersReducedMotion() ? 0 : AUTO_ADVANCE_DELAY_MS;
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      shouldFocusPromptOnNextStepRef.current = true;
      lastStepChangeAtRef.current = currentTimeMs();
      if (onSelectQuestionIndexRef.current) {
        onSelectQuestionIndexRef.current(targetIndex);
      } else {
        onAdvanceRef.current();
      }
    }, delay);
  };

  const handleSkipActiveQuestion = (event?: MouseEvent<HTMLButtonElement>) => {
    if (isResponding || disabled || !activeQuestion) return;
    if (event && event.detail > 1) return;
    if (isWithinStepChangeGuard(lastStepChangeAtRef.current)) return;
    clearAutoAdvance();
    setOptimisticSingleSelect(null);
    onClearSubmitError?.();

    if (!canRespond) {
      if (prompt.dismissible) {
        onDismiss(prompt.requestId);
      }
      return;
    }

    if (!onSkipQuestion) {
      if (prompt.dismissible) {
        onDismiss(prompt.requestId);
      }
      return;
    }

    // Honest Skip: explicitly marks the step as skipped (never silently picks Option A).
    onSkipQuestion(activeQuestion.id, null);

    if (!progress.isLastQuestion) {
      const nextDraftAnswers: Record<string, PendingUserInputDraftAnswer> = {
        ...answers,
        [activeQuestion.id]: buildSkippedPendingUserInputDraftAnswer(),
      };
      const nextUnansweredIndex = findNextUnansweredPendingUserInputQuestionIndex(
        prompt.questions,
        nextDraftAnswers,
        progress.questionIndex,
      );
      const targetIndex =
        nextUnansweredIndex !== null
          ? nextUnansweredIndex
          : Math.min(progress.questionIndex + 1, totalQuestions - 1);
      navigateToQuestionIndex(targetIndex, true);
    }
  };

  const handleAdditionalContextChange = (value: string) => {
    clearAutoAdvance();
    if (onChangeAdditionalContext) {
      onChangeAdditionalContext(value);
    } else {
      setLocalAdditionalContext(value);
    }
  };

  const handleComposerChange = (value: string) => {
    clearAutoAdvance();
    onClearSubmitError?.();
    if (isNoteMode) {
      handleAdditionalContextChange(value);
    } else if (activeQuestion && activeQuestion.allowCustomAnswer !== false) {
      onChangeCustomAnswer?.(activeQuestion.id, value);
    }
  };

  const handleNextStepFromCustomOrMulti = () => {
    if (responseDisabled || !activeQuestion) return;
    clearAutoAdvance();
    const nextUnansweredIndex = findNextUnansweredPendingUserInputQuestionIndex(
      prompt.questions,
      answers,
      progress.questionIndex,
    );
    const targetIndex =
      nextUnansweredIndex !== null
        ? nextUnansweredIndex
        : Math.min(progress.questionIndex + 1, totalQuestions - 1);
    navigateToQuestionIndex(targetIndex, true);
  };

  useEffect(() => {
    if (!activeQuestion || responseDisabled || isCollapsed) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (
        target instanceof HTMLElement &&
        target.closest('[contenteditable]:not([contenteditable="false"])')
      ) {
        return;
      }

      if (event.key === "/") {
        if (composerInputRef.current && !composerInputRef.current.disabled) {
          event.preventDefault();
          composerInputRef.current.focus();
        }
        return;
      }

      if (event.key === "Enter" && progress.isLastQuestion && progress.resolvedAnswer !== null) {
        if (target instanceof HTMLButtonElement) return;
        event.preventDefault();
        handleSubmitAll();
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const optionButtons = Array.from(
          optionListRef.current?.querySelectorAll<HTMLButtonElement>(
            "button[data-pending-user-input-option]",
          ) ?? [],
        ).filter((button) => !button.disabled);
        if (optionButtons.length === 0) return;
        const activeElement = document.activeElement;
        const currentIndex =
          activeElement instanceof HTMLButtonElement ? optionButtons.indexOf(activeElement) : -1;
        const focusInsideList = currentIndex !== -1;
        const focusOnPrompt = activeElement === promptHeadingRef.current;
        const focusOnBody =
          activeElement === null ||
          activeElement === document.body ||
          activeElement === document.documentElement;
        if (!focusInsideList && !focusOnBody && !focusOnPrompt) return;
        event.preventDefault();
        const delta = event.key === "ArrowDown" ? 1 : -1;
        const nextIndex =
          currentIndex === -1
            ? delta > 0
              ? 0
              : optionButtons.length - 1
            : (currentIndex + delta + optionButtons.length) % optionButtons.length;
        optionButtons[nextIndex]?.focus();
        return;
      }

      const digit = Number.parseInt(event.key, 10);
      if (Number.isNaN(digit) || digit < 1 || digit > 9) return;
      const optionIndex = digit - 1;
      if (optionIndex >= activeQuestion.options.length) return;
      const option = activeQuestion.options[optionIndex];
      if (!option) return;
      event.preventDefault();
      handleOptionSelection(activeQuestion.id, option.value ?? option.label);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [
    activeQuestion,
    handleOptionSelection,
    handleSubmitAll,
    isCollapsed,
    progress.isLastQuestion,
    progress.resolvedAnswer,
    responseDisabled,
  ]);

  if (!activeQuestion || !presentation) {
    return null;
  }

  if (isCollapsed) {
    return (
      <div
        data-pending-user-input-card
        data-pending-user-input-collapsed="true"
        className="flex min-w-0 items-center justify-between gap-2.5 px-4 py-2 max-sm:px-3"
      >
        <div className="sr-only" role="status" aria-live="polite">
          {liveAnnouncement}
        </div>
        <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
          <span className="size-1.5 shrink-0 rounded-full bg-state" aria-hidden="true" />
          <span className="truncate">
            {isMultiQuestion
              ? `Leonidas has ${totalQuestions} questions`
              : "Leonidas has a question"}
          </span>
          <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
            {breakdown.answered}/{totalQuestions} answered
            {breakdown.skipped > 0 ? ` · ${breakdown.skipped} skipped` : ""}
          </span>
        </div>
        <button
          type="button"
          data-pending-user-input-resume
          onClick={() => setCollapsed(false)}
          className="inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-foreground px-3 py-1 text-xs font-semibold text-background transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:min-h-9"
        >
          Resume
        </button>
      </div>
    );
  }

  let missingBeforeCount = 0;
  let firstMissingBeforeIndex = -1;
  for (let i = 0; i < totalQuestions - 1; i += 1) {
    const q = prompt.questions[i];
    if (q && resolvePendingUserInputAnswer(q, answers[q.id]) === null) {
      missingBeforeCount += 1;
      if (firstMissingBeforeIndex === -1) {
        firstMissingBeforeIndex = i;
      }
    }
  }

  const currentStepReady = progress.resolvedAnswer !== null;
  const showFinalCta =
    canRespond &&
    ((progress.isLastQuestion && currentStepReady) ||
      (progress.isComplete && !progress.isLastQuestion));
  const showNextCta =
    canRespond &&
    !showFinalCta &&
    !progress.isLastQuestion &&
    (progress.usingCustomAnswer ||
      (Boolean(activeQuestion.multiSelect) && progress.selectedOptionValues.length > 0));

  const statusLabel = isMultiQuestion
    ? `${breakdown.answered} of ${totalQuestions} answered${
        breakdown.skipped > 0 ? ` · ${breakdown.skipped} skipped` : ""
      }`
    : progress.isSkipped
      ? "Skipped"
      : currentStepReady
        ? "Ready to send"
        : "Pick an option or type your own";

  const composerPlaceholder = isNoteMode
    ? activeQuestion.allowCustomAnswer === false
      ? "Add a note with your choice (optional)..."
      : "Add a note (optional), or press Enter to send..."
    : "Type your own answer...";

  const composerAriaLabel = isNoteMode
    ? "Add an optional note"
    : `Type your own answer for ${activeQuestion.header || "question"}`;

  return (
    <div
      data-pending-user-input-card
      data-pending-user-input-merged={merged ? "true" : undefined}
      data-pending-user-input-active-index={progress.questionIndex}
      className={cn(
        // Eases in once when the question arrives. A step to the next question stays still.
        "flex w-full min-w-0 flex-col overflow-hidden transition-[opacity,translate] duration-240 ease-drawer starting:opacity-0 motion-safe:starting:translate-y-2",
        merged ? "rounded-[inherit]" : "rounded-2xl border border-border bg-card",
      )}
    >
      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>

      {/* Top clickable 3px segmented progress rail - hidden on 1-of-1 prompts */}
      {isMultiQuestion ? (
        <div
          data-pending-user-input-steps
          role="navigation"
          aria-label="Question progress"
          className="relative z-2 -mb-3.5 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${totalQuestions}, minmax(0, 1fr))` }}
        >
          {prompt.questions.map((question, index) => {
            const isActive = index === progress.questionIndex;
            const draft = answers[question.id];
            const isSkipped = isPendingUserInputDraftSkipped(draft);
            const isResolved = resolvePendingUserInputAnswer(question, draft) !== null;
            const stepState = isActive
              ? "active"
              : isSkipped
                ? "skipped"
                : isResolved
                  ? "answered"
                  : "pending";
            const summary = summarizeDraftForReview(question, draft);
            const stateDesc =
              stepState === "active"
                ? "current"
                : stepState === "answered"
                  ? `answered: ${summary.text}`
                  : stepState;
            const topic = question.header || `Question ${index + 1}`;
            const label = `Step ${index + 1} of ${totalQuestions}, ${topic}, ${stateDesc}`;
            return (
              <button
                key={question.id}
                type="button"
                aria-current={isActive ? "step" : undefined}
                aria-label={label}
                data-pending-user-input-step={index}
                data-step-state={stepState}
                data-step-answered={stepState === "answered" ? "true" : "false"}
                disabled={disabled || isResponding}
                onClick={(event) => {
                  if (event.detail > 1) return;
                  navigateToQuestionIndex(index, true);
                }}
                className={cn(
                  "group/seg relative flex h-3.5 items-start rounded-sm p-0 outline-none after:absolute after:inset-x-0 after:-top-2 after:-bottom-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:h-4 max-sm:after:-bottom-4",
                  disabled || isResponding ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "block w-full origin-top transition-[background-color,transform] duration-150 group-hover/seg:scale-y-125 motion-reduce:transition-none",
                    stepState === "active" && "h-[4px] bg-foreground",
                    stepState === "answered" && "h-[3px] bg-state",
                    stepState === "skipped" && "h-[3px]",
                    stepState === "pending" && "h-[2px] bg-muted-foreground/45",
                  )}
                  style={
                    stepState === "skipped"
                      ? {
                          backgroundImage:
                            "repeating-linear-gradient(90deg, color-mix(in srgb, var(--color-muted-foreground) 72%, var(--color-card)) 0 6px, transparent 6px 10px)",
                        }
                      : undefined
                  }
                />
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Uniform-inset header row */}
      <div
        data-pending-user-input-header
        className={cn(
          "relative z-3 flex min-w-0 items-center justify-between gap-2.5 px-4 pb-2 max-sm:px-3",
          isMultiQuestion ? "pt-2.5" : "pt-3",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="min-w-0 truncate text-xs font-semibold text-foreground">
            {activeQuestion.header || "Question"}
          </span>
          {isMultiQuestion ? (
            <span
              data-pending-user-input-count
              className="shrink-0 rounded-md border border-border bg-muted/50 px-1.5 py-px font-mono text-2xs font-medium text-muted-foreground tabular-nums"
            >
              {progress.questionIndex + 1}/{totalQuestions}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {cacheNote ? (
            <span className="me-1 inline-flex shrink-0 items-center gap-1 text-2xs text-muted-foreground tabular-nums">
              <ClockIcon className="size-3 shrink-0" aria-hidden="true" />
              <span className="max-w-28 truncate">{cacheNote}</span>
            </span>
          ) : null}

          {isMultiQuestion ? (
            <>
              <button
                type="button"
                data-pending-user-input-back
                aria-label="Previous question"
                disabled={disabled || isResponding || progress.questionIndex === 0}
                onClick={(event) => {
                  if (event.detail > 1) return;
                  navigateToQuestionIndex(Math.max(progress.questionIndex - 1, 0), true);
                }}
                className="inline-flex size-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-35 max-sm:size-9"
              >
                <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-pending-user-input-forward
                aria-label="Next question"
                disabled={disabled || isResponding || progress.questionIndex >= totalQuestions - 1}
                onClick={(event) => {
                  if (event.detail > 1) return;
                  navigateToQuestionIndex(
                    Math.min(progress.questionIndex + 1, totalQuestions - 1),
                    true,
                  );
                }}
                className="inline-flex size-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-35 max-sm:size-9"
              >
                <ChevronRightIcon className="size-3.5" aria-hidden="true" />
              </button>
              <span aria-hidden="true" className="mx-0.5 h-3.5 w-px shrink-0 bg-border" />
            </>
          ) : null}

          {prompt.dismissible || canRespond ? (
            <button
              type="button"
              data-pending-user-input-skip
              aria-label="Skip this question"
              disabled={disabled || isResponding}
              onClick={handleSkipActiveQuestion}
              className="inline-flex min-h-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-35 max-sm:min-h-9"
            >
              Skip
            </button>
          ) : null}

          <button
            type="button"
            data-pending-user-input-collapse
            aria-label="Collapse question card"
            onClick={() => setCollapsed(true)}
            className="inline-flex size-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:size-9"
          >
            <ChevronDownIcon className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Question prompt (focus target on step change) */}
      <div className="px-4 pb-2.5 max-sm:px-3">
        <p
          ref={promptHeadingRef}
          id={promptHeadingId}
          tabIndex={-1}
          className="text-sm font-medium leading-snug text-foreground wrap-anywhere focus:outline-none"
        >
          {presentation.question}
        </p>
        {activeQuestion.multiSelect ? (
          <p className="mt-0.5 text-xs text-muted-foreground">Select one or more options.</p>
        ) : null}
        {!canRespond ? (
          <p className="mt-1 text-xs text-muted-foreground">
            The AI service can no longer answer this request. Stop the reply or start a new one to
            continue.
          </p>
        ) : null}
      </div>

      {/* Options list with single unified 1/2/3 index badges & bottom scroll-fade */}
      {presentation.options.length > 0 ? (
        <div
          ref={optionListRef}
          role={activeQuestion.multiSelect ? "group" : "radiogroup"}
          aria-labelledby={promptHeadingId}
          onScroll={syncScrollFade}
          className={cn(
            "flex max-h-[min(16rem,30dvh)] flex-col gap-1.5 overflow-y-auto px-4 max-sm:px-3",
            showScrollFade ? "pb-6" : "pb-3",
          )}
          style={
            showScrollFade
              ? {
                  WebkitMaskImage:
                    "linear-gradient(to bottom, #000 0%, #000 84%, transparent 100%)",
                  maskImage: "linear-gradient(to bottom, #000 0%, #000 84%, transparent 100%)",
                }
              : undefined
          }
        >
          {presentation.options.map((option, index) => {
            const optionValue = option.value;
            const isOptimisticallySelected =
              optimisticSingleSelect?.questionId === activeQuestion.id &&
              optimisticSingleSelect.optionValue === optionValue;
            const isSelected =
              isOptimisticallySelected || progress.selectedOptionValues.includes(optionValue);
            const { label: optionLabel, recommended } = option;

            return (
              <button
                key={`${activeQuestion.id}:${optionValue}`}
                type="button"
                role={activeQuestion.multiSelect ? "checkbox" : "radio"}
                aria-checked={isSelected}
                data-pending-user-input-option={optionValue}
                data-option-selected={isSelected ? "true" : "false"}
                disabled={responseDisabled}
                onClick={(event) => handleOptionSelection(activeQuestion.id, optionValue, event)}
                className={cn(
                  "group flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-start outline-none transition-[background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:min-h-11",
                  isSelected
                    ? "border-state/65 bg-state/12 text-foreground"
                    : "border-border bg-muted/20 text-foreground hover:border-foreground/20 hover:bg-muted/40",
                  responseDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md border font-mono text-2xs font-semibold tabular-nums transition-colors duration-150",
                    isSelected
                      ? "border-state bg-state text-state-foreground"
                      : "border-border bg-foreground/8 text-foreground/85",
                  )}
                >
                  {activeQuestion.multiSelect && isSelected ? (
                    <CheckIcon className="size-3" />
                  ) : (
                    index + 1
                  )}
                </span>

                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-foreground wrap-anywhere">
                      {optionLabel}
                    </span>
                    {recommended ? (
                      <span
                        data-recommended-option
                        className="inline-flex shrink-0 items-center rounded-full bg-state px-1.5 py-px text-2xs font-semibold leading-snug text-state-foreground"
                      >
                        Recommended
                      </span>
                    ) : null}
                  </span>
                  {option.description && option.description !== option.label ? (
                    <span className="text-xs leading-snug text-muted-foreground wrap-anywhere">
                      {option.description}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* On-demand inline Review drawer (hidden by default; zero chip clutter) */}
      {isReviewOpen && isMultiQuestion ? (
        <div
          data-pending-user-input-review-drawer
          role="region"
          aria-label="Answer summary"
          className="mx-4 mb-2.5 flex flex-col gap-1 rounded-lg border border-border bg-background/70 p-2 max-sm:mx-3"
        >
          {prompt.questions.map((question, index) => {
            const summary = summarizeDraftForReview(question, answers[question.id]);
            const topic = question.header || `Question ${index + 1}`;
            return (
              <button
                key={question.id}
                type="button"
                data-pending-user-input-review-row={index}
                onClick={() => navigateToQuestionIndex(index, true)}
                className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-md px-1.5 py-1 text-start text-xs transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {index + 1}. {topic}
                </span>
                <span
                  className={cn(
                    "min-w-0 truncate text-end font-medium",
                    summary.muted ? "pe-0.5 italic text-muted-foreground" : "text-foreground",
                  )}
                >
                  {summary.text}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Non-destructive send-failure banner preserving all user answers */}
      {submitError ? (
        <div
          data-pending-user-input-error
          role="alert"
          className="mx-4 mb-2.5 flex items-center justify-between gap-2.5 rounded-lg border border-primary/50 bg-primary/10 px-3 py-2 max-sm:mx-3"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs font-semibold text-foreground">Could not send answers</span>
            <span className="text-xs text-muted-foreground wrap-anywhere">{submitError}</span>
          </div>
          <button
            type="button"
            data-pending-user-input-retry
            disabled={responseDisabled}
            onClick={() => handleSubmitAll()}
            className="inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-foreground px-2.5 py-1 text-xs font-semibold text-background transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Merged Composer Band - IS the custom answer / optional note input */}
      <div
        data-pending-user-input-merged-composer
        data-typing={isTypingInComposer ? "true" : "false"}
        data-note-mode={isNoteMode ? "true" : "false"}
        className={cn(
          "flex flex-col gap-2 border-t px-4 py-2.5 transition-[background-color,border-color] duration-150 max-sm:px-3",
          isTypingInComposer ? "border-t-state/45 bg-state/6" : "border-border bg-muted/25",
        )}
      >
        <div className="-mx-1.5 flex items-start gap-2 rounded-lg border border-transparent px-1.5 py-0.5 transition-[border-color,background-color] duration-150 focus-within:border-ring focus-within:bg-background/45">
          <PencilIcon
            aria-hidden="true"
            className={cn(
              "mt-1 size-3.5 shrink-0 transition-colors duration-150",
              isTypingInComposer ? "text-state-text" : "text-muted-foreground",
            )}
          />
          {isNoteMode ? (
            <span
              data-pending-user-input-note-badge
              className="mt-0.5 inline-flex shrink-0 items-center rounded-sm border border-border bg-secondary px-1.5 py-px text-2xs font-medium text-foreground"
            >
              Note
            </span>
          ) : null}
          <textarea
            ref={composerInputRef}
            rows={activeQuestion.initialAnswer !== undefined ? 3 : 1}
            data-pending-user-input-custom-input
            {...(isNoteMode ? { "data-pending-user-input-context-input": "true" } : {})}
            aria-label={composerAriaLabel}
            placeholder={composerPlaceholder}
            disabled={responseDisabled}
            value={composerValue}
            onChange={(event) => handleComposerChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.currentTarget.blur();
                return;
              }
              if (activeQuestion.initialAnswer !== undefined) {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  if (progress.isLastQuestion) {
                    handleSubmitAll();
                  } else {
                    handleNextStepFromCustomOrMulti();
                  }
                }
                return;
              }
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (isNoteMode) {
                  handleSubmitAll();
                } else if (progress.customAnswer.trim().length > 0) {
                  if (progress.isLastQuestion) {
                    handleSubmitAll();
                  } else {
                    handleNextStepFromCustomOrMulti();
                  }
                }
              }
            }}
            className={cn(
              "min-h-5 max-h-20 w-full min-w-0 resize-none overflow-y-auto bg-transparent text-xs leading-snug text-foreground placeholder:text-placeholder outline-none disabled:cursor-not-allowed disabled:opacity-50",
              activeQuestion.initialAnswer !== undefined && "max-h-40 resize-y",
            )}
          />
          {!isNoteMode && activeQuestion.allowCustomAnswer !== false ? (
            <kbd className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-sm border border-border bg-card px-1 font-mono text-2xs font-medium text-muted-foreground max-sm:hidden">
              /
            </kbd>
          ) : null}
        </div>

        {/* Quiet Q&A bottom bar: status count + on-demand Review + active mic + single CTA */}
        <div
          data-pending-user-input-footer
          className="flex min-w-0 items-center justify-between gap-2"
        >
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span className="min-w-0 truncate max-sm:hidden">{statusLabel}</span>
            <span className="shrink-0 sm:hidden">
              {isMultiQuestion ? `${breakdown.answered}/${totalQuestions}` : statusLabel}
            </span>
            {isMultiQuestion && breakdown.answered + breakdown.skipped > 0 ? (
              <button
                type="button"
                data-pending-user-input-review-toggle
                aria-expanded={isReviewOpen}
                onClick={() => setIsReviewOpen((open) => !open)}
                className="shrink-0 cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                {isReviewOpen ? "Hide" : "Review"}
              </button>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {voiceSlot}
            {showFinalCta ? (
              missingBeforeCount > 0 ? (
                <button
                  type="button"
                  data-pending-user-input-primary-action
                  disabled={responseDisabled}
                  onClick={() => navigateToQuestionIndex(firstMissingBeforeIndex, true)}
                  className="inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 py-1 text-xs font-semibold text-background transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-9"
                >
                  Review {missingBeforeCount} unanswered
                </button>
              ) : (
                <button
                  type="button"
                  data-pending-user-input-primary-action
                  disabled={responseDisabled}
                  onClick={() => handleSubmitAll()}
                  className="inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-foreground disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-9"
                >
                  <span>
                    {buildSendLabel(totalQuestions, breakdown.answered, breakdown.skipped)}
                  </span>
                  <span aria-hidden="true" className="font-mono text-2xs max-sm:hidden">
                    ↵
                  </span>
                </button>
              )
            ) : showNextCta ? (
              <button
                type="button"
                data-pending-user-input-primary-action
                disabled={responseDisabled}
                onClick={handleNextStepFromCustomOrMulti}
                className="inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 py-1 text-xs font-semibold text-background transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-9"
              >
                <span>Next</span>
                <span aria-hidden="true" className="font-mono text-2xs max-sm:hidden">
                  ↵
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                aria-label="Pick an option or type your own answer"
                className="inline-flex size-7 shrink-0 cursor-not-allowed items-center justify-center rounded-full border border-border bg-secondary text-muted-foreground max-sm:size-9"
              >
                <ArrowUpIcon className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
