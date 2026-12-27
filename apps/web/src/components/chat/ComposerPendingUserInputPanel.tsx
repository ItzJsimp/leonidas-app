import { useOwnerWindow } from "~/lib/ownerWindow";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import type { RuntimeRequestId } from "@t3tools/contracts";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  FileIcon,
  PaperclipIcon,
  RotateCwIcon,
  XIcon,
} from "lucide-react";
import { memo, type MouseEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import {
  buildPendingUserInputAnswers,
  buildPendingUserInputContext,
  buildSkippedPendingUserInputDraftAnswer,
  countPendingUserInputAnswerBreakdown,
  derivePendingUserInputProgress,
  findNextUnansweredPendingUserInputQuestionIndex,
  isPendingUserInputDraftSkipped,
  type PendingUserInputDraftAnswer,
  resolvePendingUserInputAnswer,
} from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";
import { cn } from "~/lib/utils";
import { readClipboardFiles, shouldHandleComposerAttachmentPaste } from "./composerAttachmentFiles";
import {
  eventPathContainsSelector,
  TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR,
  TYPE_TO_FOCUS_INTERACTIVE_SELECTOR,
} from "./leoComposerFocusRedirect";
import { PendingOptionRow, pendingOptionBadgeClass } from "./PendingOptionRow";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Tip } from "~/components/twoState/Tip";

const STEP_CHANGE_GUARD_MS = 300;
const FOCUS_HANDOVER_MS = 100;
const MAX_TEXTAREA_HEIGHT_PX = 84;

const HEADER_ICON_BUTTON =
  "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-35 max-sm:size-11";
// Looks 32 px on a phone and takes a 44 px tap.
const ROUND_HIT = "relative touch-hit max-sm:size-8";
const CHIP_BUTTON =
  "inline-flex h-full w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none max-sm:w-11";

function currentTimeMs(): number {
  return Date.now();
}

function isWithinStepChangeGuard(lastStepChangeAt: number): boolean {
  return lastStepChangeAt > 0 && Date.now() - lastStepChangeAt < STEP_CHANGE_GUARD_MS;
}

function buildSendLabel(total: number, answered: number, skipped: number): string {
  if (answered === 0 && skipped > 0) return "Send skipped";
  if (answered === 0 || (total === 1 && skipped === 0)) return "Send answer";
  const answerPart = `Send ${answered} ${answered === 1 ? "answer" : "answers"}`;
  return skipped > 0 ? `${answerPart} · ${skipped} skipped` : answerPart;
}

function describeDraft(
  question: PendingUserInput["questions"][number],
  draft: PendingUserInputDraftAnswer | undefined,
): string {
  const resolved = resolvePendingUserInputAnswer(question, draft);
  const { options } = deriveUserQuestionPresentation(question);
  const labelFor = (value: string) =>
    options.find((option) => option.value === value)?.label ?? value;
  return [resolved ?? []].flat().map(labelFor).join(", ");
}

/** Files attached to the active question. Absent when the computer cannot take them. */
export interface QuestionAttachmentControls {
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly status: "uploading" | "ready" | "failed";
  }>;
  readonly onAdd: (files: File[]) => void;
  readonly onRemove: (id: string) => void;
  readonly onRetry: (id: string) => void;
}

export interface ComposerPendingUserInputPanelProps {
  pendingUserInputs: PendingUserInput[];
  cacheNote?: string | null | undefined;
  disabled?: boolean | undefined;
  respondingRequestIds: ReadonlyArray<RuntimeRequestId>;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  collapsed?: boolean | undefined;
  onCollapsedChange?: ((collapsed: boolean) => void) | undefined;
  /** Drawn inside another card, which owns collapsing. Page-wide shortcuts stay with the composer. */
  embedded?: boolean | undefined;
  attachments?: QuestionAttachmentControls | undefined;
  /** The answer box took focus, so dictation goes there. */
  onAnswerFocus?: (() => void) | undefined;
  submitError?: string | null | undefined;
  onClearSubmitError?: (() => void) | undefined;
  onToggleOption: (questionId: string, optionValue: string) => void;
  onChangeCustomAnswer?: ((questionId: string, value: string) => void) | undefined;
  onSelectQuestionIndex?: ((index: number) => void) | undefined;
  onSkipQuestion?: ((questionId: string, optionValue: string | null) => void) | undefined;
  onSubmit?:
    | ((answers: Record<string, string | string[]>, additionalContext: string) => void)
    | undefined;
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
      controlledCollapsed={props.collapsed}
      onCollapsedChange={props.onCollapsedChange}
      embedded={props.embedded ?? false}
      attachments={props.attachments}
      onAnswerFocus={props.onAnswerFocus}
      submitError={props.submitError ?? null}
      onClearSubmitError={props.onClearSubmitError}
      onToggleOption={props.onToggleOption}
      onChangeCustomAnswer={props.onChangeCustomAnswer}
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
  controlledCollapsed,
  onCollapsedChange,
  embedded,
  attachments,
  onAnswerFocus,
  submitError,
  onClearSubmitError,
  onToggleOption,
  onChangeCustomAnswer,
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
  controlledCollapsed: boolean | undefined;
  onCollapsedChange: ((collapsed: boolean) => void) | undefined;
  embedded: boolean;
  attachments: QuestionAttachmentControls | undefined;
  onAnswerFocus: (() => void) | undefined;
  submitError: string | null;
  onClearSubmitError: (() => void) | undefined;
  onToggleOption: (questionId: string, optionValue: string) => void;
  onChangeCustomAnswer: ((questionId: string, value: string) => void) | undefined;
  onSelectQuestionIndex: ((index: number) => void) | undefined;
  onSkipQuestion: ((questionId: string, optionValue: string | null) => void) | undefined;
  onSubmit: ComposerPendingUserInputPanelProps["onSubmit"];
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

  const optionListRef = useRef<HTMLDivElement | null>(null);
  const promptHeadingRef = useRef<HTMLParagraphElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastStepChangeAtRef = useRef<number>(-1);
  const shouldFocusPromptOnNextStepRef = useRef<boolean>(false);

  const onAdvanceRef = useRef(onAdvance);
  const onSelectQuestionIndexRef = useRef(onSelectQuestionIndex);
  const onSubmitRef = useRef(onSubmit);

  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(false);
  const isCollapsed = controlledCollapsed ?? uncontrolledCollapsed;

  const view = useOwnerWindow();
  const liveAnnouncement = activeQuestion
    ? isMultiQuestion
      ? `Question ${progress.questionIndex + 1} of ${totalQuestions}: ${activeQuestion.header || "Question"}`
      : activeQuestion.header || "Question"
    : "";
  const [showScrollFade, setShowScrollFade] = useState(false);

  const hasPick = progress.selectedOptionValues.length > 0;
  const answerText = progress.activeDraft?.customAnswer ?? "";
  useEffect(() => {
    onAdvanceRef.current = onAdvance;
    onSelectQuestionIndexRef.current = onSelectQuestionIndex;
    onSubmitRef.current = onSubmit;
  }, [onAdvance, onSelectQuestionIndex, onSubmit]);

  // A question that arrives while the message box is focused but empty takes the focus, so the
  // number keys pick an option. A message in progress keeps it.
  useEffect(() => {
    if (embedded || isCollapsed) return;
    // The message box takes the focus back just after a send, so look a moment later.
    const timer = view.setTimeout(() => {
      const active = view.document.activeElement as HTMLElement | null;
      if (
        active?.isContentEditable &&
        active.closest("[data-chat-composer-form]") &&
        !active.textContent?.trim()
      ) {
        promptHeadingRef.current?.focus({ preventScroll: true });
      }
    }, FOCUS_HANDOVER_MS);
    return () => view.clearTimeout(timer);
  }, [embedded, isCollapsed, view]);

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
    if (answerText.length === 0) {
      el.style.height = "20px";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(MAX_TEXTAREA_HEIGHT_PX, Math.max(20, el.scrollHeight))}px`;
  }, [activeQuestion?.initialAnswer, answerText, isCollapsed]);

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
    if (onCollapsedChange) {
      onCollapsedChange(next);
    } else {
      setUncontrolledCollapsed(next);
    }
  };

  const navigateToQuestionIndex = (nextIndex: number, focusPrompt = true) => {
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
      onSubmitRef.current(resolved, buildPendingUserInputContext(prompt.questions, targetAnswers));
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
    onClearSubmitError?.();

    onToggleOption(questionId, optionValue);
  };

  const handleSkipActiveQuestion = (event?: MouseEvent<HTMLButtonElement>) => {
    if (isResponding || disabled || !activeQuestion) return;
    if (event && event.detail > 1) return;
    if (isWithinStepChangeGuard(lastStepChangeAtRef.current)) return;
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
    const nextDraftAnswers: Record<string, PendingUserInputDraftAnswer> = {
      ...answers,
      [activeQuestion.id]: buildSkippedPendingUserInputDraftAnswer(),
    };

    // The only question has nothing left to confirm.
    if (!isMultiQuestion) {
      handleSubmitAll(nextDraftAnswers);
    } else if (!progress.isLastQuestion) {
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

  const handleAnswerTextChange = (value: string) => {
    onClearSubmitError?.();
    if (activeQuestion) onChangeCustomAnswer?.(activeQuestion.id, value);
  };

  const handleNextStep = () => {
    if (responseDisabled || !activeQuestion) return;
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

  const handlePrimaryAction = () => {
    if (progress.resolvedAnswer === null) return;
    if (progress.isLastQuestion || progress.isComplete) handleSubmitAll();
    else handleNextStep();
  };

  const attachFiles = (files: File[]) => {
    if (!attachments || responseDisabled || files.length === 0) return;
    onClearSubmitError?.();
    attachments.onAdd(files);
  };

  useEffect(() => {
    if (!activeQuestion || responseDisabled || isCollapsed || embedded) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // An open menu or dialog owns the keys.
      if (view.document.querySelector(TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR)) return;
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

      if (event.key === "Enter" && progress.resolvedAnswer !== null) {
        if (eventPathContainsSelector(event, TYPE_TO_FOCUS_INTERACTIVE_SELECTOR)) return;
        event.preventDefault();
        handlePrimaryAction();
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const optionButtons = Array.from(
          optionListRef.current?.querySelectorAll<HTMLButtonElement>(
            "button[data-pending-user-input-option]",
          ) ?? [],
        ).filter((button) => !button.disabled);
        if (optionButtons.length === 0) return;
        const activeElement = view.document.activeElement;
        const currentIndex =
          activeElement instanceof HTMLButtonElement ? optionButtons.indexOf(activeElement) : -1;
        const focusInsideList = currentIndex !== -1;
        const focusOnPrompt = activeElement === promptHeadingRef.current;
        const focusOnBody =
          activeElement === null ||
          activeElement === view.document.body ||
          activeElement === view.document.documentElement;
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
      if (optionIndex === activeQuestion.options.length && composerInputRef.current) {
        event.preventDefault();
        composerInputRef.current.focus();
        return;
      }
      if (optionIndex >= activeQuestion.options.length) return;
      const option = activeQuestion.options[optionIndex];
      if (!option) return;
      event.preventDefault();
      handleOptionSelection(activeQuestion.id, option.value ?? option.label);
    };
    view.document.addEventListener("keydown", handler);
    return () => view.document.removeEventListener("keydown", handler);
  }, [
    activeQuestion,
    embedded,
    handleOptionSelection,
    handlePrimaryAction,
    isCollapsed,
    progress.resolvedAnswer,
    responseDisabled,
    view,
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
          className="inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-foreground px-3 py-1 text-xs font-semibold text-background transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:min-h-11"
        >
          Resume
        </button>
      </div>
    );
  }

  let missingBeforeCount = 0;
  for (let i = 0; i < totalQuestions - 1; i += 1) {
    const q = prompt.questions[i];
    if (q && resolvePendingUserInputAnswer(q, answers[q.id]) === null) {
      missingBeforeCount += 1;
    }
  }

  const contextOnly = activeQuestion.allowCustomAnswer === false;
  const hasOptions = presentation.options.length > 0;
  const placeholder =
    contextOnly || hasPick
      ? "Add context (optional)"
      : hasOptions
        ? "Other: type your own answer"
        : "Type your answer";
  const isLiteral = activeQuestion.initialAnswer !== undefined;
  const finalStep = progress.isLastQuestion || progress.isComplete;
  // handleSubmitAll opens the first open question, so the last step can point back to it.
  const primary = !finalStep
    ? { label: "Next question", icon: ArrowRightIcon }
    : missingBeforeCount > 0 && progress.resolvedAnswer !== null
      ? { label: `Answer ${missingBeforeCount} more`, icon: ArrowLeftIcon }
      : {
          label: buildSendLabel(totalQuestions, breakdown.answered, breakdown.skipped),
          icon: ArrowUpIcon,
        };
  const primaryDisabled = responseDisabled || progress.resolvedAnswer === null;
  const PrimaryIcon = primary.icon;
  const otherIsAnswer = !contextOnly && !hasPick && progress.resolvedAnswer !== null;

  return (
    <div
      data-pending-user-input-card
      data-pending-user-input-active-index={progress.questionIndex}
      data-question-number-keys={
        embedded || responseDisabled || presentation.options.length === 0
          ? undefined
          : presentation.options.length + 1
      }
      className="flex w-full min-w-0 flex-col overflow-hidden"
    >
      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>

      {isMultiQuestion ? (
        <div
          data-pending-user-input-steps
          role="navigation"
          aria-label="Question progress"
          className="relative z-4 -mb-2 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${totalQuestions}, minmax(0, 1fr))` }}
        >
          {prompt.questions.map((question, index) => {
            const isActive = index === progress.questionIndex;
            const draft = answers[question.id];
            const isResolved = resolvePendingUserInputAnswer(question, draft) !== null;
            const stepState = isActive
              ? "active"
              : isPendingUserInputDraftSkipped(draft)
                ? "skipped"
                : isResolved
                  ? "answered"
                  : "pending";
            const stateDesc =
              stepState === "active"
                ? "current"
                : stepState === "answered"
                  ? `answered: ${describeDraft(question, draft)}`
                  : stepState;
            const label = `Step ${index + 1} of ${totalQuestions}, ${question.header || `Question ${index + 1}`}, ${stateDesc}`;
            return (
              <button
                key={question.id}
                type="button"
                aria-current={isActive ? "step" : undefined}
                aria-label={label}
                data-pending-user-input-step={index}
                data-step-state={stepState}
                disabled={disabled || isResponding}
                onClick={(event) => {
                  if (event.detail > 1) return;
                  navigateToQuestionIndex(index, true);
                }}
                className={cn(
                  "group/seg relative flex h-4 items-start p-0 outline-none max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:top-0 max-sm:after:h-11 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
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

      <div
        data-pending-user-input-header
        /* The tap area of the progress bar lies over the question text, and the buttons lie over it. */
        className="flex min-w-0 items-start justify-between gap-2.5 pt-2.5 pr-2 pb-2 pl-3.5 max-sm:pr-1.5 max-sm:pl-3"
      >
        <div className="min-w-0 flex-1 pt-0.5">
          <p
            ref={promptHeadingRef}
            id={promptHeadingId}
            tabIndex={-1}
            className="text-sm font-semibold leading-snug text-foreground wrap-anywhere focus:outline-none"
          >
            {presentation.question}
          </p>
          {activeQuestion.multiSelect ? (
            <p className="mt-0.5 text-xs text-muted-foreground">Pick one or more</p>
          ) : null}
          {!canRespond ? (
            <p className="mt-1 text-xs text-muted-foreground">
              The AI service can no longer answer this request. Stop the reply or start a new one to
              continue.
            </p>
          ) : null}
        </div>

        <div className="relative z-5 flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground">
          {cacheNote ? (
            <span className="me-1 inline-flex shrink-0 items-center gap-1 text-2xs tabular-nums">
              <ClockIcon className="size-3 shrink-0" aria-hidden="true" />
              <span className="max-w-28 truncate">{cacheNote}</span>
            </span>
          ) : null}
          {isMultiQuestion ? (
            <>
              <span
                data-pending-user-input-count
                className="me-1 shrink-0 tabular-nums max-sm:hidden @max-md:hidden"
              >
                {progress.questionIndex + 1} of {totalQuestions}
              </span>
              {/* A phone or a narrow chat uses the progress bar instead. */}
              <Tip text="Previous question">
                <button
                  type="button"
                  data-pending-user-input-back
                  aria-label="Previous question"
                  disabled={disabled || isResponding || progress.questionIndex === 0}
                  onClick={(event) => {
                    if (event.detail > 1) return;
                    navigateToQuestionIndex(progress.questionIndex - 1, true);
                  }}
                  className={cn(HEADER_ICON_BUTTON, "max-sm:hidden @max-md:hidden")}
                >
                  <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
                </button>
              </Tip>
              <Tip text="Next question">
                <button
                  type="button"
                  data-pending-user-input-forward
                  aria-label="Next question"
                  disabled={
                    disabled || isResponding || progress.questionIndex >= totalQuestions - 1
                  }
                  onClick={(event) => {
                    if (event.detail > 1) return;
                    navigateToQuestionIndex(progress.questionIndex + 1, true);
                  }}
                  className={cn(HEADER_ICON_BUTTON, "max-sm:hidden @max-md:hidden")}
                >
                  <ChevronRightIcon className="size-3.5" aria-hidden="true" />
                </button>
              </Tip>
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
              className={cn(HEADER_ICON_BUTTON, "w-auto px-2 font-medium max-sm:w-auto")}
            >
              Skip
            </button>
          ) : null}
          {embedded ? null : (
            <Tip text="Collapse question card">
              <button
                type="button"
                data-pending-user-input-collapse
                aria-label="Collapse question card"
                onClick={() => setCollapsed(true)}
                className={HEADER_ICON_BUTTON}
              >
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
              </button>
            </Tip>
          )}
        </div>
      </div>

      {hasOptions ? (
        <div
          ref={optionListRef}
          role={activeQuestion.multiSelect ? "group" : "radiogroup"}
          aria-labelledby={promptHeadingId}
          onScroll={syncScrollFade}
          className="flex max-h-[min(22rem,38dvh)] flex-col gap-1.5 overflow-y-auto px-3 pb-1.5 max-sm:px-2"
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
          {presentation.options.map((option) => {
            const isSelected = progress.selectedOptionValues.includes(option.value);
            return (
              <PendingOptionRow
                key={`${activeQuestion.id}:${option.value}`}
                role={activeQuestion.multiSelect ? "checkbox" : "radio"}
                aria-checked={isSelected}
                data-pending-user-input-option={option.value}
                data-option-selected={isSelected ? "true" : "false"}
                disabled={responseDisabled}
                onClick={(event) => handleOptionSelection(activeQuestion.id, option.value, event)}
                badge={option.letter}
                label={option.label}
                recommended={option.recommended}
                description={
                  option.description && option.description !== option.label
                    ? option.reasons.map((reason) => (
                        <span key={`${reason.label}:${reason.text}`} className="block">
                          {reason.label ? (
                            <span className="font-medium text-foreground">{reason.label} </span>
                          ) : null}
                          {reason.text}
                        </span>
                      ))
                    : undefined
                }
                selected={isSelected}
                marked={activeQuestion.multiSelect}
              />
            );
          })}
        </div>
      ) : null}

      <div
        data-pending-user-input-other
        data-other-is-answer={otherIsAnswer ? "true" : "false"}
        onDragOver={(event) => {
          if (!attachments || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onDrop={(event) => {
          if (!attachments || event.dataTransfer.files.length === 0) return;
          event.preventDefault();
          event.stopPropagation();
          attachFiles(Array.from(event.dataTransfer.files));
        }}
        className={cn(
          "mx-3 mb-3 flex items-end gap-2.5 rounded-lg border py-1 pr-1 pl-2.5 transition-[background-color,border-color] duration-150 focus-within:border-ring max-sm:mx-2 max-sm:mb-2.5",
          otherIsAnswer ? "border-state/65 bg-state/12" : "border-border bg-muted/20",
        )}
      >
        {hasOptions ? (
          <span
            aria-hidden="true"
            className={cn(pendingOptionBadgeClass(otherIsAnswer), "mt-1 self-start max-sm:mt-1.5")}
          >
            {String.fromCharCode(65 + presentation.options.length)}
          </span>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1 max-sm:py-1.5">
          <textarea
            ref={composerInputRef}
            rows={isLiteral ? 3 : 1}
            data-pending-user-input-custom-input
            aria-label={contextOnly || hasPick ? "Add context" : "Your own answer"}
            placeholder={placeholder}
            disabled={responseDisabled}
            value={answerText}
            onFocus={onAnswerFocus}
            onChange={(event) => handleAnswerTextChange(event.target.value)}
            onPaste={(event) => {
              const files = readClipboardFiles(event.clipboardData);
              const plainText = event.clipboardData.getData("text/plain");
              if (
                !attachments ||
                files.length === 0 ||
                !shouldHandleComposerAttachmentPaste({ files, plainText })
              ) {
                return;
              }
              event.preventDefault();
              attachFiles(files);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.currentTarget.blur();
                return;
              }
              if (event.key !== "Enter" || event.nativeEvent?.isComposing) return;
              // A prefilled answer is a document: plain Enter adds a line there.
              if (isLiteral ? !(event.metaKey || event.ctrlKey) : event.shiftKey) return;
              event.preventDefault();
              handlePrimaryAction();
            }}
            className={cn(
              "min-h-5 max-h-20 w-full min-w-0 resize-none overflow-y-auto bg-transparent text-xs leading-5 text-foreground placeholder:text-placeholder outline-none disabled:cursor-not-allowed disabled:opacity-50",
              isLiteral && "max-h-40 resize-y",
            )}
          />
          {attachments && attachments.items.length > 0 ? (
            <ul aria-label="Attached files" className="flex min-w-0 flex-wrap gap-1.5">
              {attachments.items.map((item) => (
                <li
                  key={item.id}
                  data-question-attachment={item.status}
                  className={cn(
                    "flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md border pl-2 text-xs max-sm:h-11",
                    item.status === "failed"
                      ? "border-error/50 text-error-foreground"
                      : "border-border bg-secondary text-foreground",
                  )}
                >
                  <FileIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  <Tooltip>
                    <TooltipTrigger render={<span className="max-w-44 truncate" />}>
                      {item.name}
                    </TooltipTrigger>
                    <TooltipPopup>{item.name}</TooltipPopup>
                  </Tooltip>
                  {item.status === "uploading" ? (
                    <span className="shrink-0 text-muted-foreground">Uploading</span>
                  ) : null}
                  {item.status === "failed" ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={`Upload ${item.name} again`}
                            disabled={responseDisabled}
                            onClick={() => attachments.onRetry(item.id)}
                            className={CHIP_BUTTON}
                          />
                        }
                      >
                        <RotateCwIcon className="size-3" aria-hidden="true" />
                      </TooltipTrigger>
                      <TooltipPopup>Upload again</TooltipPopup>
                    </Tooltip>
                  ) : null}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label={`Remove ${item.name}`}
                          disabled={responseDisabled}
                          onClick={() => attachments.onRemove(item.id)}
                          className={CHIP_BUTTON}
                        />
                      }
                    >
                      <XIcon className="size-3" aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipPopup>Remove</TooltipPopup>
                  </Tooltip>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1 max-sm:gap-2">
          {attachments ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = "";
                  attachFiles(files);
                }}
              />
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      data-pending-user-input-attach
                      aria-label="Attach files to this answer"
                      disabled={responseDisabled}
                      onClick={() => fileInputRef.current?.click()}
                      className={cn(HEADER_ICON_BUTTON, ROUND_HIT)}
                    />
                  }
                >
                  <PaperclipIcon className="size-4" aria-hidden="true" />
                </TooltipTrigger>
                <TooltipPopup>Attach files</TooltipPopup>
              </Tooltip>
            </>
          ) : null}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  data-pending-user-input-primary-action
                  aria-label={primary.label}
                  disabled={primaryDisabled}
                  onClick={handlePrimaryAction}
                  className={cn(
                    "inline-flex size-7 shrink-0 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 max-sm:size-8",
                    ROUND_HIT,
                    primaryDisabled
                      ? "cursor-not-allowed bg-secondary text-muted-foreground"
                      : primary.icon === ArrowUpIcon
                        ? "cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-primary-foreground"
                        : "cursor-pointer bg-foreground text-background hover:bg-foreground/90 focus-visible:outline-background",
                  )}
                />
              }
            >
              <PrimaryIcon className="size-4" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup>{primary.label}</TooltipPopup>
          </Tooltip>
        </div>
      </div>

      {/* A failed send keeps every answer. */}
      {submitError ? (
        <div
          data-pending-user-input-error
          role="alert"
          className="mx-3 mb-3 flex items-center justify-between gap-2.5 rounded-lg border border-primary/50 bg-primary/10 px-3 py-2 max-sm:mx-2"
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
            className="inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-foreground px-2.5 py-1 text-xs font-semibold text-background transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-50 max-sm:min-h-11"
          >
            Retry
          </button>
        </div>
      ) : null}
    </div>
  );
});
