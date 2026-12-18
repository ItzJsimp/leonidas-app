import type { RuntimeRequestId } from "@t3tools/contracts";
import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  Easing,
  FadeInUp,
  FadeOutDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ControlPill } from "../../components/ui/ControlPill";
import { cn } from "../../lib/cn";
import {
  isPendingUserInputDraftSkipped,
  type PendingUserInput,
  type PendingUserInputDraftAnswer,
} from "../../lib/threadActivity";
import {
  PendingUserInputFooter,
  PendingUserInputQuestionBody,
  PendingUserInputReviewDrawer,
  PendingUserInputStepPills,
} from "./PendingUserInputStepContent";
import { USER_INPUT_TOGGLE_DURATION_MS } from "./pendingUserInputLayout";
import {
  clampPendingUserInputStepIndex,
  countPendingUserInputAnswerBreakdown,
  derivePendingUserInputPrimaryAction,
  findNextUnansweredQuestionIndex,
  isPendingUserInputQuestionAnswered,
  resolveOptionSelectionTransition,
  resolveSkipQuestionTransition,
  USER_INPUT_AUTO_ADVANCE_DELAY_MS,
  USER_INPUT_STEP_CHANGE_GUARD_MS,
  type PendingUserInputStepTransition,
  type UserInputSubmitOptions,
} from "../../lib/pendingUserInputStepper";

export interface PendingUserInputCardProps {
  readonly canOperateThread: boolean;
  readonly pendingUserInput: PendingUserInput;
  readonly maxHeight: number;
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  readonly onStopThread?: () => void;
  readonly cardProgress?: SharedValue<number>;
  readonly cardCoverage?: SharedValue<number>;
  readonly onInputFocusChange?: (focused: boolean) => void;
  readonly drafts: Record<string, PendingUserInputDraftAnswer>;
  readonly answers: Record<string, string | ReadonlyArray<string>> | null;
  readonly additionalContext: string;
  readonly respondingUserInputId: RuntimeRequestId | null;
  readonly onApplyDrafts: (
    requestId: RuntimeRequestId,
    nextDrafts: Record<string, PendingUserInputDraftAnswer>,
  ) => void;
  readonly onChangeCustomAnswer: (
    requestId: RuntimeRequestId,
    questionId: string,
    customAnswer: string,
  ) => void;
  readonly onChangeAdditionalContext: (
    requestId: RuntimeRequestId,
    additionalContext: string,
  ) => void;
  readonly onSubmit: (options?: UserInputSubmitOptions) => Promise<unknown>;
  readonly onDismiss: () => Promise<unknown>;
}

/**
 * Android cannot use the overlay: it does not hit-test touches outside a
 * parent's bounds, which made everything above the bar-sized wrapper
 * untouchable.
 */
const EXPANDED_CARD_IS_OVERLAY = Platform.OS === "ios";

const CARD_LAYOUT_TRANSITION = LinearTransition.duration(200);

function isWithinStepChangeGuard(lastStepChangeAt: number): boolean {
  return lastStepChangeAt > 0 && Date.now() - lastStepChangeAt < USER_INPUT_STEP_CHANGE_GUARD_MS;
}

export function PendingUserInputCard(props: PendingUserInputCardProps) {
  const requestId = props.pendingUserInput.requestId;
  const questions = props.pendingUserInput.questions;
  const questionCount = questions.length;
  const isMultiQuestion = questionCount > 1;
  const canRespond = props.pendingUserInput.responseCapability !== "not_resumable";
  const isResponding = props.respondingUserInputId === requestId;
  const responseDisabled = !canRespond || isResponding;

  const [stepState, setStepState] = useState<{
    readonly requestId: RuntimeRequestId;
    readonly index: number;
  }>({ requestId, index: 0 });
  const [reviewOpenState, setReviewOpenState] = useState<{
    readonly requestId: RuntimeRequestId;
    readonly open: boolean;
  }>({ requestId, open: false });
  const [optimisticSelect, setOptimisticSelect] = useState<{
    readonly requestId: RuntimeRequestId;
    readonly questionId: string;
    readonly optionValue: string;
  } | null>(null);

  const autoAdvanceTimerRef = useRef<{
    readonly requestId: RuntimeRequestId;
    readonly timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const lastStepChangeAtRef = useRef<number>(0);
  const bodyScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const clearAutoAdvanceTimer = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      clearTimeout(autoAdvanceTimerRef.current.timer);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  const cancelPendingAutoAdvance = useCallback(() => {
    clearAutoAdvanceTimer();
    setOptimisticSelect(null);
  }, [clearAutoAdvanceTimer]);

  useEffect(() => {
    const pending = autoAdvanceTimerRef.current;
    if (pending && (props.collapsed || pending.requestId !== requestId)) {
      clearAutoAdvanceTimer();
    }
    return () => {
      clearAutoAdvanceTimer();
    };
  }, [clearAutoAdvanceTimer, props.collapsed, requestId]);

  const rawIndex = stepState.requestId === requestId ? stepState.index : 0;
  const activeIndex = clampPendingUserInputStepIndex(rawIndex, questionCount);
  const activeQuestion = questions[activeIndex];
  const activeDraft = activeQuestion ? props.drafts[activeQuestion.id] : undefined;
  const isLastStep = questionCount <= 1 || activeIndex >= questionCount - 1;
  const reviewOpen = reviewOpenState.requestId === requestId && reviewOpenState.open;

  const breakdown = countPendingUserInputAnswerBreakdown(questions, props.drafts);
  const activeQuestionAnswered = activeQuestion
    ? isPendingUserInputQuestionAnswered(activeQuestion, activeDraft)
    : false;
  const activeQuestionSkipped = isPendingUserInputDraftSkipped(activeDraft);
  const nextUnansweredIndex = findNextUnansweredQuestionIndex(questions, props.drafts, activeIndex);

  const isNoteMode =
    activeQuestion !== undefined &&
    (activeQuestion.allowCustomAnswer === false ||
      (isLastStep &&
        !activeQuestion.multiSelect &&
        activeQuestion.initialAnswer === undefined &&
        activeQuestion.options.length > 0 &&
        (activeDraft?.selectedOptionValues?.length ?? 0) > 0));

  const navigateToStep = useCallback(
    (nextIndex: number) => {
      cancelPendingAutoAdvance();
      const clamped = clampPendingUserInputStepIndex(nextIndex, questionCount);
      lastStepChangeAtRef.current = Date.now();
      setStepState({ requestId, index: clamped });
      setReviewOpenState({ requestId, open: false });
      bodyScrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    [cancelPendingAutoAdvance, questionCount, requestId],
  );

  const applyStepperTransition = useCallback(
    (
      question: ThreadUserInputQuestion,
      transition: PendingUserInputStepTransition,
      selectedOptionValue?: string,
    ) => {
      props.onApplyDrafts(requestId, transition.nextDrafts);
      if (transition.kind === "advance") {
        if (selectedOptionValue) {
          setOptimisticSelect({
            requestId,
            questionId: question.id,
            optionValue: selectedOptionValue,
          });
          clearAutoAdvanceTimer();
          const timer = setTimeout(() => {
            autoAdvanceTimerRef.current = null;
            navigateToStep(transition.nextIndex);
          }, USER_INPUT_AUTO_ADVANCE_DELAY_MS);
          autoAdvanceTimerRef.current = { requestId, timer };
        } else {
          navigateToStep(transition.nextIndex);
        }
      }
    },
    [clearAutoAdvanceTimer, navigateToStep, props, requestId],
  );

  const handleSelectOption = (optionValue: string) => {
    if (
      !activeQuestion ||
      responseDisabled ||
      isWithinStepChangeGuard(lastStepChangeAtRef.current)
    ) {
      return;
    }
    cancelPendingAutoAdvance();
    const transition = resolveOptionSelectionTransition({
      questions,
      drafts: props.drafts,
      activeIndex,
      optionValue,
      customInputOpen: false,
      contextExpanded: false,
      additionalContext: props.additionalContext,
      canAutoSubmit: false,
    });
    applyStepperTransition(activeQuestion, transition, optionValue);
  };

  const handleSkipQuestion = () => {
    if (
      !activeQuestion ||
      responseDisabled ||
      isWithinStepChangeGuard(lastStepChangeAtRef.current)
    ) {
      return;
    }
    cancelPendingAutoAdvance();
    const transition = resolveSkipQuestionTransition({
      questions,
      drafts: props.drafts,
      activeIndex,
      customInputOpen: false,
      contextExpanded: false,
      additionalContext: props.additionalContext,
      canAutoSubmit: false,
    });
    if (!transition) {
      return;
    }
    applyStepperTransition(activeQuestion, transition);
  };

  const handleManualSubmit = () => {
    cancelPendingAutoAdvance();
    Keyboard.dismiss();
    if (breakdown.firstUnansweredIndex !== -1) {
      navigateToStep(breakdown.firstUnansweredIndex);
      return;
    }
    void props.onSubmit({
      ...(props.answers ? { answers: props.answers } : {}),
      additionalContext: props.additionalContext,
    });
  };

  const handleInputSubmitEditing = () => {
    if (responseDisabled) {
      return;
    }
    if (isNoteMode) {
      handleManualSubmit();
      return;
    }
    if (!isLastStep && activeQuestionAnswered) {
      const targetIndex =
        nextUnansweredIndex !== -1
          ? nextUnansweredIndex
          : Math.min(activeIndex + 1, questionCount - 1);
      navigateToStep(targetIndex);
      return;
    }
    if (props.canOperateThread && props.answers !== null) {
      handleManualSubmit();
    }
  };

  const handleToggleCollapsed = () => {
    cancelPendingAutoAdvance();
    setReviewOpenState({ requestId, open: false });
    props.onToggleCollapsed();
  };

  const cardCoverage = props.cardCoverage;
  const barHeightRef = useRef(0);
  const cardHeightRef = useRef(0);
  const cardHeight = useSharedValue(0);
  const notifyCoverage = useCallback(() => {
    if (!cardCoverage) {
      return;
    }
    const coverage = Math.max(0, cardHeightRef.current - barHeightRef.current);
    if (coverage === cardCoverage.value) {
      return;
    }
    if (cardCoverage.value === 0) {
      cardCoverage.value = coverage;
      return;
    }
    cardCoverage.value = withTiming(coverage, {
      duration: USER_INPUT_TOGGLE_DURATION_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [cardCoverage]);
  const handleBarLayout = useCallback(
    (event: LayoutChangeEvent) => {
      barHeightRef.current = event.nativeEvent.layout.height;
      notifyCoverage();
    },
    [notifyCoverage],
  );
  const handleCardLayout = useCallback(
    (event: LayoutChangeEvent) => {
      cardHeightRef.current = event.nativeEvent.layout.height;
      cardHeight.value = event.nativeEvent.layout.height;
      notifyCoverage();
    },
    [cardHeight, notifyCoverage],
  );
  const cardProgress = props.cardProgress;
  const cardAnimatedStyle = useAnimatedStyle(() => {
    const progress = cardProgress === undefined ? 1 : cardProgress.value;
    return {
      transform: [{ translateY: (1 - progress) * cardHeight.value }],
    };
  });

  const primaryAction = derivePendingUserInputPrimaryAction({
    questions,
    drafts: props.drafts,
    activeIndex,
    activeQuestion,
    questionCount,
    activeQuestionAnswered,
    nextUnansweredIndex,
    customInputVisible: true,
    hasCompleteAnswers: props.answers !== null,
    canOperateThread: props.canOperateThread,
    responseDisabled,
    isAutoSubmitting: false,
  });

  const statusLabel = isMultiQuestion
    ? `${breakdown.answered} of ${questionCount} answered${
        breakdown.skipped > 0 ? ` · ${breakdown.skipped} skipped` : ""
      }`
    : activeQuestionSkipped
      ? "Skipped"
      : activeQuestionAnswered
        ? "Ready to send"
        : "Pick an option or type your own";

  const renderCard = EXPANDED_CARD_IS_OVERLAY || !props.collapsed;
  const showBar = props.collapsed || EXPANDED_CARD_IS_OVERLAY;
  const bar = showBar ? (
    <View
      onLayout={handleBarLayout}
      pointerEvents={props.collapsed ? "auto" : "none"}
      accessibilityElementsHidden={!props.collapsed}
      importantForAccessibility={props.collapsed ? "auto" : "no-hide-descendants"}
      className="flex-row items-center gap-2 rounded-full border border-border bg-card-alt py-1.5 pl-4 pr-1.5"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Resume ${questionCount} ${questionCount === 1 ? "question" : "questions"}`}
        onPress={handleToggleCollapsed}
        className="min-h-10 flex-1 flex-row items-center gap-2 active:opacity-70"
      >
        <View className="h-2 w-2 rounded-full bg-prominent-action" />
        <Text numberOfLines={1} className="shrink font-t3-medium text-xs text-foreground">
          {isMultiQuestion ? `Leonidas has ${questionCount} questions` : "Leonidas has a question"}
        </Text>
        <Text className="font-sans text-xs tabular-nums text-foreground-muted">
          {breakdown.answered}/{questionCount} answered
        </Text>
        <View className="flex-1" />
        <View className="rounded-lg bg-foreground px-2.5 py-1">
          <Text className="font-t3-bold text-xs text-background">Resume</Text>
        </View>
      </Pressable>
      {props.onStopThread ? (
        <ControlPill
          accessibilityLabel="Stop"
          icon="stop.fill"
          variant="danger"
          className="h-9 w-9"
          disabled={!props.canOperateThread}
          onPress={props.onStopThread}
        />
      ) : null}
    </View>
  ) : null;

  const card = renderCard ? (
    <Animated.View
      onLayout={handleCardLayout}
      pointerEvents={props.collapsed ? "none" : "auto"}
      accessibilityElementsHidden={props.collapsed}
      importantForAccessibility={props.collapsed ? "no-hide-descendants" : "auto"}
      entering={
        EXPANDED_CARD_IS_OVERLAY
          ? undefined
          : FadeInUp.duration(USER_INPUT_TOGGLE_DURATION_MS).easing(Easing.out(Easing.cubic))
      }
      exiting={
        EXPANDED_CARD_IS_OVERLAY
          ? undefined
          : FadeOutDown.duration(USER_INPUT_TOGGLE_DURATION_MS).easing(Easing.out(Easing.cubic))
      }
      layout={CARD_LAYOUT_TRANSITION}
      className="overflow-hidden rounded-[20px] border border-border bg-card-alt"
      style={
        EXPANDED_CARD_IS_OVERLAY
          ? [{ maxHeight: props.maxHeight }, cardAnimatedStyle]
          : { maxHeight: props.maxHeight }
      }
    >
      <PendingUserInputStepPills
        questions={questions}
        drafts={props.drafts}
        activeIndex={activeIndex}
        disabled={isResponding}
        onSelectStep={navigateToStep}
      />

      <View
        className={cn(
          "flex-row items-center justify-between gap-2 px-3.5 pb-2",
          isMultiQuestion ? "pt-2.5" : "pt-3",
        )}
      >
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <Text
            numberOfLines={1}
            className="min-w-0 shrink font-t3-bold text-[13px] text-foreground"
          >
            {activeQuestion?.header || "Question"}
          </Text>
          {isMultiQuestion ? (
            <View className="shrink-0 rounded-md border border-border bg-subtle px-1.5 py-0.5">
              <Text className="font-mono text-[11px] font-medium tabular-nums text-foreground-muted">
                {activeIndex + 1}/{questionCount}
              </Text>
            </View>
          ) : null}
        </View>

        <View className="shrink-0 flex-row items-center gap-0.5">
          {isMultiQuestion ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous question"
                disabled={isResponding || activeIndex <= 0}
                hitSlop={6}
                onPress={() => navigateToStep(activeIndex - 1)}
                className={cn(
                  "h-9 w-9 items-center justify-center rounded-md active:opacity-70",
                  (isResponding || activeIndex <= 0) && "opacity-35",
                )}
              >
                <SymbolView
                  name="chevron.left"
                  size={13}
                  tintColorClassName="accent-icon-subtle"
                  type="monochrome"
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next question"
                disabled={isResponding || activeIndex >= questionCount - 1}
                hitSlop={6}
                onPress={() => navigateToStep(activeIndex + 1)}
                className={cn(
                  "h-9 w-9 items-center justify-center rounded-md active:opacity-70",
                  (isResponding || activeIndex >= questionCount - 1) && "opacity-35",
                )}
              >
                <SymbolView
                  name="chevron.right"
                  size={13}
                  tintColorClassName="accent-icon-subtle"
                  type="monochrome"
                />
              </Pressable>
              <View className="mx-0.5 h-3.5 w-px bg-border" />
            </>
          ) : null}

          {canRespond ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip this question"
              disabled={responseDisabled}
              hitSlop={6}
              onPress={handleSkipQuestion}
              className={cn(
                "min-h-9 items-center justify-center rounded-md px-2 py-1 active:opacity-70",
                responseDisabled && "opacity-40",
              )}
            >
              <Text className="font-t3-medium text-xs text-foreground-secondary">Skip</Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Collapse question card"
            hitSlop={6}
            onPress={handleToggleCollapsed}
            className="h-9 w-9 items-center justify-center rounded-md active:opacity-70"
          >
            <SymbolView
              name="chevron.down"
              size={13}
              tintColorClassName="accent-icon-subtle"
              type="monochrome"
            />
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={bodyScrollRef}
        bounces={false}
        className="min-h-0"
        contentContainerClassName="gap-2.5 px-3.5 pb-3"
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        showsVerticalScrollIndicator
        style={{ flexShrink: 1 }}
      >
        {!canRespond ? (
          <Text className="font-sans text-sm leading-5 text-adaptive-neutral-600-400">
            The AI service can no longer answer this request. Stop the reply or start a new one to
            continue.
          </Text>
        ) : null}
        {activeQuestion ? (
          <PendingUserInputQuestionBody
            key={activeQuestion.id}
            requestId={requestId}
            question={activeQuestion}
            questions={questions}
            draft={activeDraft}
            disabled={responseDisabled}
            confirmedOptionValue={
              optimisticSelect?.requestId === requestId &&
              optimisticSelect.questionId === activeQuestion.id
                ? optimisticSelect.optionValue
                : null
            }
            onSelectOption={handleSelectOption}
          />
        ) : null}
      </ScrollView>

      {reviewOpen && isMultiQuestion ? (
        <PendingUserInputReviewDrawer
          questions={questions}
          drafts={props.drafts}
          onSelectStep={navigateToStep}
        />
      ) : null}

      {activeQuestion ? (
        <PendingUserInputFooter
          requestId={requestId}
          question={activeQuestion}
          questions={questions}
          draft={activeDraft}
          canOperateThread={props.canOperateThread}
          disabled={responseDisabled}
          isNoteMode={isNoteMode}
          additionalContext={props.additionalContext}
          statusLabel={statusLabel}
          showReviewToggle={isMultiQuestion && breakdown.answered + breakdown.skipped > 0}
          reviewOpen={reviewOpen}
          hasNextUnanswered={nextUnansweredIndex !== -1}
          primaryAction={primaryAction}
          onToggleReview={() =>
            setReviewOpenState((cur) => ({
              requestId,
              open: cur.requestId === requestId ? !cur.open : true,
            }))
          }
          onChangeCustomAnswer={(value) => {
            cancelPendingAutoAdvance();
            props.onChangeCustomAnswer(requestId, activeQuestion.id, value);
          }}
          onChangeAdditionalContext={(value) => {
            cancelPendingAutoAdvance();
            props.onChangeAdditionalContext(requestId, value);
          }}
          onSubmitEditing={handleInputSubmitEditing}
          onPressPrimary={() => {
            if (primaryAction?.kind === "next") {
              const targetIndex =
                nextUnansweredIndex !== -1
                  ? nextUnansweredIndex
                  : Math.min(activeIndex + 1, questionCount - 1);
              navigateToStep(targetIndex);
            } else if (
              primaryAction?.kind === "review-missing" &&
              primaryAction.targetIndex !== undefined
            ) {
              navigateToStep(primaryAction.targetIndex);
            } else {
              handleManualSubmit();
            }
          }}
          onInputFocusChange={props.onInputFocusChange}
        />
      ) : null}
    </Animated.View>
  ) : null;

  return (
    <View className="relative">
      {bar}
      {EXPANDED_CARD_IS_OVERLAY ? (
        <View
          pointerEvents={props.collapsed ? "none" : "box-none"}
          className="absolute inset-x-0 bottom-0 justify-end overflow-hidden"
          style={{ height: props.maxHeight }}
        >
          {card}
        </View>
      ) : (
        card
      )}
    </View>
  );
}
