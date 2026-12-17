import { memo, useEffect, useRef, useState } from "react";
import { type RuntimeRequestId } from "@t3tools/contracts";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import {
  CheckIcon,
  ChevronLeftIcon,
  MessageSquareTextIcon,
  PencilIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { type PendingUserInput } from "../../session-logic";
import {
  buildPendingUserInputAnswers,
  buildRecommendedPendingUserInputAnswers,
  buildRecommendedPendingUserInputDraftAnswer,
  derivePendingUserInputProgress,
  findNextUnansweredPendingUserInputQuestionIndex,
  resolvePendingUserInputAnswer,
  resolveRecommendedPendingUserInputOptionValue,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { rovingGroup } from "~/lib/rovingGroup";
import { cn } from "~/lib/utils";
import { ComposerBanner } from "./ComposerBanner";

const AUTO_ADVANCE_DELAY_MS = 150;

interface PendingUserInputPanelProps {
  cacheNote?: string | null;
  pendingUserInputs: PendingUserInput[];
  disabled?: boolean;
  respondingRequestIds: RuntimeRequestId[];
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  additionalContext?: string | undefined;
  onToggleOption: (questionId: string, optionValue: string) => void;
  onChangeCustomAnswer?: (questionId: string, value: string) => void;
  onChangeAdditionalContext?: (value: string) => void;
  onSelectQuestionIndex?: (index: number) => void;
  onSkipQuestion?: (questionId: string, optionValue: string | null) => void;
  onUseRecommended?: () => void;
  onSubmit?: (answersOverride?: Record<string, string | string[]>) => void;
  onAdvance: () => void;
  onDismiss: (requestId: RuntimeRequestId) => void;
}

export const ComposerPendingUserInputPanel = memo(function ComposerPendingUserInputPanel({
  cacheNote = null,
  pendingUserInputs,
  disabled = false,
  respondingRequestIds,
  answers,
  questionIndex,
  additionalContext,
  onToggleOption,
  onChangeCustomAnswer,
  onChangeAdditionalContext,
  onSelectQuestionIndex,
  onSkipQuestion,
  onUseRecommended,
  onSubmit,
  onAdvance,
  onDismiss,
}: PendingUserInputPanelProps) {
  if (pendingUserInputs.length === 0) return null;
  const activePrompt = pendingUserInputs[0];
  if (!activePrompt) return null;

  return (
    <ComposerPendingUserInputCard
      key={activePrompt.requestId}
      prompt={activePrompt}
      cacheNote={cacheNote}
      disabled={disabled}
      isResponding={respondingRequestIds.includes(activePrompt.requestId)}
      answers={answers}
      questionIndex={questionIndex}
      additionalContext={additionalContext}
      onToggleOption={onToggleOption}
      onChangeCustomAnswer={onChangeCustomAnswer}
      onChangeAdditionalContext={onChangeAdditionalContext}
      onSelectQuestionIndex={onSelectQuestionIndex}
      onSkipQuestion={onSkipQuestion}
      onUseRecommended={onUseRecommended}
      onSubmit={onSubmit}
      onAdvance={onAdvance}
      onDismiss={onDismiss}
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
  onToggleOption,
  onChangeCustomAnswer,
  onChangeAdditionalContext,
  onSelectQuestionIndex,
  onSkipQuestion,
  onUseRecommended,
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
  onToggleOption: (questionId: string, optionValue: string) => void;
  onChangeCustomAnswer: ((questionId: string, value: string) => void) | undefined;
  onChangeAdditionalContext: ((value: string) => void) | undefined;
  onSelectQuestionIndex: ((index: number) => void) | undefined;
  onSkipQuestion: ((questionId: string, optionValue: string | null) => void) | undefined;
  onUseRecommended: (() => void) | undefined;
  onSubmit: ((answersOverride?: Record<string, string | string[]>) => void) | undefined;
  onAdvance: () => void;
  onDismiss: (requestId: RuntimeRequestId) => void;
}) {
  // Message-mode requests remain answerable after their provider turn ends.
  const canRespond = prompt.responseCapability !== "not_resumable";
  const responseDisabled = disabled || isResponding || !canRespond;
  const progress = derivePendingUserInputProgress(prompt.questions, answers, questionIndex);
  const activeQuestion = progress.activeQuestion;
  const presentation = activeQuestion ? deriveUserQuestionPresentation(activeQuestion) : null;
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const optionListRef = useRef<HTMLDivElement | null>(null);
  const customInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const contextInputRef = useRef<HTMLInputElement | null>(null);

  const onAdvanceRef = useRef(onAdvance);
  const onSelectQuestionIndexRef = useRef(onSelectQuestionIndex);
  const onSubmitRef = useRef(onSubmit);

  const [optimisticSingleSelect, setOptimisticSingleSelect] = useState<{
    questionId: string;
    optionValue: string;
  } | null>(null);
  const [collapsedQuestionId, setCollapsedQuestionId] = useState<string | null>(null);
  const isCollapsed = collapsedQuestionId !== null && collapsedQuestionId === activeQuestion?.id;

  const [customInputOpenQuestionId, setCustomInputOpenQuestionId] = useState<string | null>(null);
  const [isContextExpanded, setIsContextExpanded] = useState(false);
  const [localAdditionalContext, setLocalAdditionalContext] = useState("");
  const [revisitedWhileComplete, setRevisitedWhileComplete] = useState(false);

  const effectiveAdditionalContext = controlledAdditionalContext ?? localAdditionalContext;
  const hasAdditionalContext = effectiveAdditionalContext.trim().length > 0;

  const isCustomInputOpen =
    activeQuestion !== null &&
    activeQuestion.allowCustomAnswer !== false &&
    (customInputOpenQuestionId === activeQuestion.id ||
      activeQuestion.options.length === 0 ||
      activeQuestion.initialAnswer !== undefined ||
      progress.usingCustomAnswer);

  const isAutoSubmitPaused =
    isCustomInputOpen ||
    isContextExpanded ||
    hasAdditionalContext ||
    revisitedWhileComplete ||
    progress.isComplete;

  const otherQuestionsAllAnswered =
    activeQuestion !== null &&
    prompt.questions.every(
      (question) =>
        question.id === activeQuestion.id ||
        resolvePendingUserInputAnswer(question, answers[question.id]) !== null,
    );

  const hasAnyRecommendedOptions = prompt.questions.some((question) => question.options.length > 0);

  useEffect(() => {
    onAdvanceRef.current = onAdvance;
  }, [onAdvance]);

  useEffect(() => {
    onSelectQuestionIndexRef.current = onSelectQuestionIndex;
  }, [onSelectQuestionIndex]);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  const clearAutoAdvance = () => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  };

  // A delayed answer only advances its own question while permission remains granted.
  useEffect(() => {
    const clear = () => {
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
    if (disabled || isResponding || isCollapsed || activeQuestion?.id === undefined) {
      clear();
    }
    return clear;
  }, [activeQuestion?.id, disabled, isCollapsed, isResponding]);

  useEffect(() => {
    if (customInputOpenQuestionId !== null && customInputOpenQuestionId === activeQuestion?.id) {
      customInputRef.current?.focus();
    }
  }, [activeQuestion?.id, customInputOpenQuestionId]);

  useEffect(() => {
    if (isContextExpanded) {
      contextInputRef.current?.focus();
    }
  }, [isContextExpanded]);

  const navigateToQuestionIndex = (nextIndex: number) => {
    clearAutoAdvance();
    setOptimisticSingleSelect(null);
    if (progress.isComplete) {
      setRevisitedWhileComplete(true);
    }
    if (onSelectQuestionIndex) {
      onSelectQuestionIndex(nextIndex);
    } else if (nextIndex > progress.questionIndex) {
      onAdvance();
    }
  };

  const handlePrimaryAdvanceOrSubmit = () => {
    if (responseDisabled || !activeQuestion) return;
    clearAutoAdvance();
    if (progress.isComplete) {
      const resolved = buildPendingUserInputAnswers(prompt.questions, answers);
      if (onSubmit && resolved) {
        onSubmit(resolved);
      } else {
        onAdvance();
      }
      return;
    }
    if (!progress.canAdvance) return;
    const nextUnansweredIndex = findNextUnansweredPendingUserInputQuestionIndex(
      prompt.questions,
      answers,
      progress.questionIndex,
    );
    if (nextUnansweredIndex !== null && onSelectQuestionIndex) {
      onSelectQuestionIndex(nextUnansweredIndex);
      return;
    }
    onAdvance();
  };

  const handleOptionSelection = (questionId: string, optionValue: string) => {
    if (responseDisabled || !activeQuestion) return;
    clearAutoAdvance();
    if (activeQuestion.multiSelect) {
      onToggleOption(questionId, optionValue);
      return;
    }
    // A second click on the chosen option clears it.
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
    const nextDraftAnswers: Record<string, PendingUserInputDraftAnswer> = {
      ...answers,
      [questionId]: nextDraft,
    };
    const nextUnansweredIndex = findNextUnansweredPendingUserInputQuestionIndex(
      prompt.questions,
      nextDraftAnswers,
      progress.questionIndex,
    );

    setOptimisticSingleSelect({ questionId, optionValue });
    onToggleOption(questionId, optionValue);

    if (nextUnansweredIndex !== null) {
      if (isCustomInputOpen) return;
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        if (onSelectQuestionIndexRef.current) {
          onSelectQuestionIndexRef.current(nextUnansweredIndex);
        } else {
          onAdvanceRef.current();
        }
      }, AUTO_ADVANCE_DELAY_MS);
      return;
    }

    if (isAutoSubmitPaused) {
      return;
    }

    const completedAnswers = buildPendingUserInputAnswers(prompt.questions, nextDraftAnswers);
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      if (onSubmitRef.current && completedAnswers) {
        onSubmitRef.current(completedAnswers);
      } else {
        onAdvanceRef.current();
      }
    }, AUTO_ADVANCE_DELAY_MS);
  };

  const handleSkipActiveQuestion = () => {
    if (isResponding || disabled || !activeQuestion) return;
    clearAutoAdvance();
    setOptimisticSingleSelect(null);

    if (!canRespond) {
      if (prompt.dismissible) {
        onDismiss(prompt.requestId);
      }
      return;
    }

    const recommendedValue = resolveRecommendedPendingUserInputOptionValue(activeQuestion);
    if (recommendedValue === null && prompt.questions.length === 1 && prompt.dismissible) {
      onDismiss(prompt.requestId);
      return;
    }

    const skippedDraft = buildRecommendedPendingUserInputDraftAnswer(activeQuestion);
    const nextDraftAnswers: Record<string, PendingUserInputDraftAnswer> = {
      ...answers,
      [activeQuestion.id]: skippedDraft,
    };

    if (onSkipQuestion) {
      onSkipQuestion(activeQuestion.id, recommendedValue);
    } else if (recommendedValue !== null) {
      if (!progress.selectedOptionValues.includes(recommendedValue)) {
        onToggleOption(activeQuestion.id, recommendedValue);
      }
    } else {
      onDismiss(prompt.requestId);
      return;
    }

    const nextUnansweredIndex = findNextUnansweredPendingUserInputQuestionIndex(
      prompt.questions,
      nextDraftAnswers,
      progress.questionIndex,
    );
    if (nextUnansweredIndex !== null) {
      if (onSelectQuestionIndex) {
        onSelectQuestionIndex(nextUnansweredIndex);
      } else {
        onAdvance();
      }
      return;
    }

    if (isAutoSubmitPaused) {
      return;
    }

    const completedAnswers = buildPendingUserInputAnswers(prompt.questions, nextDraftAnswers);
    if (onSubmit && completedAnswers) {
      onSubmit(completedAnswers);
    } else {
      onAdvance();
    }
  };

  const handleUseRecommended = () => {
    if (responseDisabled) return;
    clearAutoAdvance();
    setOptimisticSingleSelect(null);
    if (onUseRecommended) {
      onUseRecommended();
      return;
    }
    const completedAnswers = buildRecommendedPendingUserInputAnswers(prompt.questions, answers);
    if (onSubmit && completedAnswers) {
      onSubmit(completedAnswers);
    } else {
      onAdvance();
    }
  };

  const handleOpenCustomInput = () => {
    if (responseDisabled || !activeQuestion || activeQuestion.allowCustomAnswer === false) return;
    clearAutoAdvance();
    setOptimisticSingleSelect(null);
    setCustomInputOpenQuestionId(activeQuestion.id);
  };

  const handleCloseCustomInput = () => {
    setCustomInputOpenQuestionId(null);
  };

  const handleCustomAnswerChange = (questionId: string, value: string) => {
    clearAutoAdvance();
    setCustomInputOpenQuestionId(questionId);
    onChangeCustomAnswer?.(questionId, value);
  };

  const handleToggleContext = () => {
    clearAutoAdvance();
    setIsContextExpanded((open) => !open);
  };

  const handleAdditionalContextChange = (value: string) => {
    clearAutoAdvance();
    if (onChangeAdditionalContext) {
      onChangeAdditionalContext(value);
    } else {
      setLocalAdditionalContext(value);
    }
  };

  // Keyboard shortcuts:
  // - Number keys 1-9 select corresponding options when focus is outside editable fields.
  // - ArrowUp / ArrowDown move focus across option buttons inside the active question.
  useEffect(() => {
    if (!activeQuestion || responseDisabled || isCollapsed) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        return;
      }
      if (
        target instanceof HTMLElement &&
        target.closest('[contenteditable]:not([contenteditable="false"])')
      ) {
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const optionButtons = Array.from(
          optionListRef.current?.querySelectorAll<HTMLButtonElement>(
            "button[data-pending-user-input-option], button[data-pending-user-input-custom-trigger]",
          ) ?? [],
        ).filter((button) => !button.disabled);
        if (optionButtons.length === 0) return;
        const activeElement = document.activeElement;
        const currentIndex =
          activeElement instanceof HTMLButtonElement ? optionButtons.indexOf(activeElement) : -1;
        const focusInsideList = currentIndex !== -1;
        const focusOnBody =
          activeElement === null ||
          activeElement === document.body ||
          activeElement === document.documentElement;
        if (!focusInsideList && !focusOnBody) return;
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
  }, [activeQuestion, handleOptionSelection, isCollapsed, optionListRef, responseDisabled]);

  if (!activeQuestion || !presentation) {
    return null;
  }

  const showPrimaryAction =
    canRespond &&
    (activeQuestion.multiSelect ||
      isCustomInputOpen ||
      isContextExpanded ||
      hasAdditionalContext ||
      revisitedWhileComplete ||
      progress.isComplete ||
      progress.canAdvance);

  const primaryActionWillSubmit = progress.isComplete || otherQuestionsAllAnswered;
  const primaryActionLabel = isResponding
    ? "Submitting..."
    : primaryActionWillSubmit
      ? prompt.questions.length > 1
        ? "Submit answers"
        : "Submit"
      : "Next";
  const primaryActionDisabled =
    responseDisabled || (progress.isComplete ? false : !progress.canAdvance);

  const showUseRecommended = canRespond && !progress.isComplete && hasAnyRecommendedOptions;

  return (
    <Collapsible
      open={!isCollapsed}
      onOpenChange={(open) => {
        setCollapsedQuestionId(open ? null : activeQuestion.id);
      }}
    >
      <ComposerBanner.Row>
        <ComposerBanner.Icon />
        <ComposerBanner.Content>
          {/* Only the title is the disclosure, so Skip can be a real button beside it. */}
          <CollapsibleTrigger
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-md text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            title={
              isCollapsed
                ? "Show the question and its options"
                : "Hide the question and its options"
            }
            data-pending-user-input-toggle={isCollapsed ? "collapsed" : "expanded"}
          >
            <span className="shrink-0 font-medium text-muted-foreground">
              {activeQuestion.header}
            </span>
            {isCollapsed ? (
              <span className="min-w-0 flex-1 truncate text-secondary-label">
                {presentation.question}
              </span>
            ) : (
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                Waiting on your answer
              </span>
            )}
            <ComposerBanner.ToggleIcon expanded={!isCollapsed} />
          </CollapsibleTrigger>
          {cacheNote ? (
            <span className="min-w-0 truncate text-3xs text-warning">{cacheNote}</span>
          ) : null}
        </ComposerBanner.Content>
        <ComposerBanner.Actions>
          {prompt.questions.length > 1 ? (
            <span className="text-3xs font-medium text-muted-foreground tabular-nums">
              {progress.questionIndex + 1}/{prompt.questions.length}
            </span>
          ) : null}
          {prompt.dismissible || canRespond ? (
            <ComposerBanner.Dismiss
              aria-label="Skip this question with the recommended option"
              title="Skip this question with the recommended option"
              className="w-auto px-1.5 text-xs"
              disabled={disabled || isResponding}
              data-pending-user-input-skip
              onClick={handleSkipActiveQuestion}
            >
              Skip
            </ComposerBanner.Dismiss>
          ) : null}
        </ComposerBanner.Actions>
      </ComposerBanner.Row>
      <CollapsiblePanel>
        <ComposerBanner.Scroll>
          <ComposerBanner.Body className="pe-1 pb-1.5 wrap-anywhere">
            {prompt.questions.length > 1 ? (
              <div
                ref={rovingGroup}
                role="tablist"
                aria-label="Questions"
                data-pending-user-input-steps
                className="mb-2 flex min-w-0 flex-wrap items-center gap-1.5"
              >
                {prompt.questions.map((question, index) => {
                  const isActive = index === progress.questionIndex;
                  const isAnswered =
                    resolvePendingUserInputAnswer(question, answers[question.id]) !== null;
                  return (
                    <button
                      key={question.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-pending-user-input-step={index}
                      data-step-answered={isAnswered ? "true" : "false"}
                      disabled={disabled || isResponding}
                      onClick={() => navigateToQuestionIndex(index)}
                      className={cn(
                        "inline-flex min-w-0 max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                        isActive
                          ? "border-primary bg-muted/60 font-medium text-foreground"
                          : isAnswered
                            ? "border-border bg-muted/30 text-foreground/85 hover:bg-muted/45"
                            : "border-border bg-transparent text-muted-foreground hover:bg-muted/30 hover:text-foreground",
                        (disabled || isResponding) && "cursor-not-allowed opacity-50",
                        !disabled && !isResponding && "cursor-pointer",
                      )}
                    >
                      <span className="shrink-0 tabular-nums">Q{index + 1}</span>
                      {question.header ? (
                        <span
                          className={cn(
                            "max-w-28 truncate",
                            isActive ? "text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {question.header}
                        </span>
                      ) : null}
                      {isAnswered ? (
                        <>
                          <CheckIcon
                            className="size-3 shrink-0 text-state-text"
                            aria-hidden="true"
                          />
                          <span className="sr-only">Answered</span>
                        </>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <p className="text-sm text-foreground/85">{presentation.question}</p>
            {activeQuestion.multiSelect ? (
              <p className="mt-1 text-secondary-label text-sm">Select one or more options.</p>
            ) : null}

            <div ref={optionListRef} className="mt-2 space-y-1">
              {presentation.options.map((option, index) => {
                const optionValue = option.value;
                const isOptimisticallySelected =
                  optimisticSingleSelect?.questionId === activeQuestion.id &&
                  optimisticSingleSelect.optionValue === optionValue;
                const isSelected =
                  isOptimisticallySelected || progress.selectedOptionValues.includes(optionValue);
                const shortcutKey = index < 9 ? index + 1 : null;
                const { label: optionLabel, recommended } = option;
                const className = cn(
                  "group flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left outline-none transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  isSelected
                    ? "border-foreground/30 bg-muted/55 text-foreground"
                    : "border-border bg-transparent text-foreground/85 hover:bg-muted/30",
                  responseDisabled && "opacity-50 cursor-not-allowed",
                  !responseDisabled && "cursor-pointer",
                );
                return (
                  <button
                    key={`${activeQuestion.id}:${optionValue}`}
                    type="button"
                    data-pending-user-input-option={optionValue}
                    data-option-selected={isSelected ? "true" : "false"}
                    aria-pressed={isSelected}
                    disabled={responseDisabled}
                    onClick={() => {
                      handleOptionSelection(activeQuestion.id, optionValue);
                    }}
                    className={className}
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        <span className="shrink-0 text-muted-foreground">{option.letter}</span>
                        <span>{optionLabel}</span>
                        {recommended ? (
                          <span
                            data-recommended-option
                            className="rounded-full bg-state px-1.5 py-px text-3xs font-medium text-state-foreground"
                          >
                            Recommended
                          </span>
                        ) : null}
                      </span>
                      {option.description && option.description !== option.label ? (
                        <span className="text-secondary-label text-sm">{option.description}</span>
                      ) : null}
                    </div>
                    {isSelected ? (
                      <CheckIcon
                        data-option-check
                        className="size-3.5 shrink-0 text-foreground"
                        aria-hidden="true"
                      />
                    ) : shortcutKey !== null ? (
                      // Number keys pick an option; phones have none, so the hint hides there.
                      <kbd className="flex size-5 shrink-0 items-center justify-center rounded border border-border text-3xs font-medium text-muted-foreground tabular-nums max-sm:hidden">
                        {shortcutKey}
                      </kbd>
                    ) : null}
                  </button>
                );
              })}

              {activeQuestion.allowCustomAnswer !== false ? (
                isCustomInputOpen ? (
                  <div
                    data-pending-user-input-custom-container
                    className="rounded-md border border-border bg-muted/20 p-2"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                        <PencilIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                        Type your own
                      </span>
                      {activeQuestion.options.length > 0 &&
                      activeQuestion.initialAnswer === undefined &&
                      progress.customAnswer.trim().length === 0 ? (
                        <button
                          type="button"
                          aria-label="Close custom answer input"
                          onClick={handleCloseCustomInput}
                          className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                        >
                          <XIcon className="size-3" />
                        </button>
                      ) : null}
                    </div>
                    {activeQuestion.initialAnswer !== undefined ? (
                      <textarea
                        ref={(node) => {
                          customInputRef.current = node;
                        }}
                        rows={3}
                        data-pending-user-input-custom-input
                        aria-label={`Custom answer for ${activeQuestion.header}`}
                        placeholder="Type your own answer..."
                        disabled={responseDisabled}
                        value={progress.customAnswer}
                        onChange={(event) =>
                          handleCustomAnswerChange(activeQuestion.id, event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                            event.preventDefault();
                            handlePrimaryAdvanceOrSubmit();
                          }
                        }}
                        className="w-full min-w-0 resize-y rounded-md border border-input-strong bg-background px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    ) : (
                      <input
                        ref={(node) => {
                          customInputRef.current = node;
                        }}
                        type="text"
                        data-pending-user-input-custom-input
                        aria-label={`Custom answer for ${activeQuestion.header}`}
                        placeholder="Type your own answer..."
                        disabled={responseDisabled}
                        value={progress.customAnswer}
                        onChange={(event) =>
                          handleCustomAnswerChange(activeQuestion.id, event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            handlePrimaryAdvanceOrSubmit();
                          } else if (
                            event.key === "Escape" &&
                            activeQuestion.options.length > 0 &&
                            progress.customAnswer.trim().length === 0
                          ) {
                            event.preventDefault();
                            handleCloseCustomInput();
                          }
                        }}
                        className="w-full min-w-0 rounded-md border border-input-strong bg-background px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    data-pending-user-input-custom-trigger
                    disabled={responseDisabled}
                    onClick={handleOpenCustomInput}
                    className={cn(
                      "group flex w-full items-center gap-2 rounded-md border border-border bg-transparent px-2.5 py-2 text-left text-sm text-foreground/85 outline-none transition-colors duration-150 hover:bg-muted/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      responseDisabled && "cursor-not-allowed opacity-50",
                      !responseDisabled && "cursor-pointer",
                    )}
                  >
                    <PencilIcon
                      className="size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 font-medium">Type your own</span>
                  </button>
                )
              ) : null}
            </div>

            {isContextExpanded ? (
              <div
                data-pending-user-input-context-panel
                className="mt-2 rounded-md border border-border bg-muted/20 p-2"
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label
                    htmlFor={`pending-context-${prompt.requestId}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Context for all questions (optional)
                  </label>
                  <button
                    type="button"
                    aria-label="Collapse additional context"
                    onClick={() => setIsContextExpanded(false)}
                    className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  >
                    <XIcon className="size-3" />
                  </button>
                </div>
                <input
                  id={`pending-context-${prompt.requestId}`}
                  ref={contextInputRef}
                  type="text"
                  data-pending-user-input-context-input
                  placeholder="Add extra context or constraints for your answers..."
                  disabled={responseDisabled}
                  value={effectiveAdditionalContext}
                  onChange={(event) => handleAdditionalContextChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && progress.isComplete) {
                      event.preventDefault();
                      handlePrimaryAdvanceOrSubmit();
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      setIsContextExpanded(false);
                    }
                  }}
                  className="w-full min-w-0 rounded-md border border-input-strong bg-background px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            ) : null}

            <div
              data-pending-user-input-footer
              className="mt-2.5 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {progress.questionIndex > 0 ? (
                  <button
                    type="button"
                    data-pending-user-input-back
                    disabled={disabled || isResponding}
                    onClick={() => navigateToQuestionIndex(Math.max(progress.questionIndex - 1, 0))}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border border-border bg-transparent px-2 py-1 text-xs font-medium text-foreground/85 transition-colors duration-150 hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      (disabled || isResponding) && "cursor-not-allowed opacity-50",
                      !disabled && !isResponding && "cursor-pointer",
                    )}
                  >
                    <ChevronLeftIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    Back
                  </button>
                ) : null}

                {canRespond ? (
                  <button
                    type="button"
                    data-pending-user-input-context-toggle
                    aria-expanded={isContextExpanded}
                    disabled={responseDisabled}
                    onClick={handleToggleContext}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border border-border bg-transparent px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted/40 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      (isContextExpanded || hasAdditionalContext) && "text-foreground",
                      responseDisabled && "cursor-not-allowed opacity-50",
                      !responseDisabled && "cursor-pointer",
                    )}
                  >
                    {hasAdditionalContext ? (
                      <>
                        <MessageSquareTextIcon
                          className="size-3 shrink-0 text-state-text"
                          aria-hidden="true"
                        />
                        <span>Context added</span>
                        <span
                          data-pending-user-input-context-indicator
                          className="size-1.5 shrink-0 rounded-full bg-state"
                          aria-hidden="true"
                        />
                      </>
                    ) : (
                      <>
                        <PlusIcon className="size-3 shrink-0" aria-hidden="true" />
                        <span>Add context</span>
                      </>
                    )}
                  </button>
                ) : null}
              </div>

              <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                {showUseRecommended ? (
                  <button
                    type="button"
                    data-pending-user-input-use-recommended
                    disabled={responseDisabled}
                    onClick={handleUseRecommended}
                    className={cn(
                      "inline-flex items-center rounded-md border border-border bg-transparent px-2.5 py-1 text-xs font-medium text-foreground/85 transition-colors duration-150 hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                      responseDisabled && "cursor-not-allowed opacity-50",
                      !responseDisabled && "cursor-pointer",
                    )}
                  >
                    Use recommended
                  </button>
                ) : null}

                {showPrimaryAction ? (
                  <button
                    type="button"
                    data-pending-user-input-primary-action
                    disabled={primaryActionDisabled}
                    onClick={handlePrimaryAdvanceOrSubmit}
                    className={cn(
                      "inline-flex items-center justify-center rounded-full bg-primary px-3.5 py-1 text-xs font-medium text-primary-foreground shadow-xs transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-foreground",
                      primaryActionDisabled && "cursor-not-allowed opacity-50 shadow-none",
                      !primaryActionDisabled && "cursor-pointer",
                    )}
                  >
                    {primaryActionLabel}
                  </button>
                ) : null}
              </div>
            </div>
          </ComposerBanner.Body>
        </ComposerBanner.Scroll>
      </CollapsiblePanel>
    </Collapsible>
  );
});
