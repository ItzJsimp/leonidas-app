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
import type { PendingUserInput, PendingUserInputDraftAnswer } from "../../lib/threadActivity";
import {
  PendingUserInputFooter,
  PendingUserInputQuestionBody,
  PendingUserInputStepPills,
} from "./PendingUserInputStepContent";
import {
  USER_INPUT_AUTO_SUBMIT_DELAY_MS,
  USER_INPUT_TOGGLE_DURATION_MS,
} from "./pendingUserInputLayout";
import {
  clampPendingUserInputStepIndex,
  countAnsweredPendingUserInputQuestions,
  derivePendingUserInputPrimaryAction,
  findNextUnansweredQuestionIndex,
  getRecommendedOptionValue,
  isCustomAnswerInputVisible,
  isPendingUserInputQuestionAnswered,
  normalizePendingUserInputAdditionalContext,
  resolveOptionSelectionTransition,
  resolveSkipQuestionTransition,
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

export function PendingUserInputCard(props: PendingUserInputCardProps) {
  const requestId = props.pendingUserInput.requestId;
  const questions = props.pendingUserInput.questions;
  const questionCount = questions.length;
  const canRespond = props.pendingUserInput.responseCapability !== "not_resumable";
  const isResponding = props.respondingUserInputId === requestId;
  const responseDisabled = !canRespond || isResponding;
  const canAutoSubmit = props.canOperateThread && !responseDisabled;

  const [stepState, setStepState] = useState<{
    readonly requestId: RuntimeRequestId;
    readonly index: number;
  }>({ requestId, index: 0 });
  const [customOpenState, setCustomOpenState] = useState<{
    readonly requestId: RuntimeRequestId;
    readonly byQuestionId: Record<string, boolean>;
    readonly autoFocusQuestionId: string | null;
  }>({ requestId, byQuestionId: {}, autoFocusQuestionId: null });
  const [contextState, setContextState] = useState<{
    readonly requestId: RuntimeRequestId;
    readonly expanded: boolean;
    readonly autoFocus: boolean;
  }>({ requestId, expanded: false, autoFocus: false });
  const [autoSubmitConfirm, setAutoSubmitConfirm] = useState<{
    readonly requestId: RuntimeRequestId;
    readonly questionId: string;
    readonly optionValue: string;
  } | null>(null);

  const autoSubmitTimerRef = useRef<{
    readonly requestId: RuntimeRequestId;
    readonly timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const bodyScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const clearAutoSubmitTimer = useCallback(() => {
    if (autoSubmitTimerRef.current !== null) {
      clearTimeout(autoSubmitTimerRef.current.timer);
      autoSubmitTimerRef.current = null;
    }
  }, []);

  const cancelPendingAutoSubmit = useCallback(() => {
    clearAutoSubmitTimer();
    setAutoSubmitConfirm(null);
  }, [clearAutoSubmitTimer]);

  useEffect(() => {
    const pending = autoSubmitTimerRef.current;
    if (pending && (props.collapsed || pending.requestId !== requestId)) {
      clearAutoSubmitTimer();
    }
    return () => {
      clearAutoSubmitTimer();
    };
  }, [clearAutoSubmitTimer, props.collapsed, requestId]);

  const rawIndex = stepState.requestId === requestId ? stepState.index : 0;
  const activeIndex = clampPendingUserInputStepIndex(rawIndex, questionCount);
  const activeQuestion = questions[activeIndex];
  const activeDraft = activeQuestion ? props.drafts[activeQuestion.id] : undefined;

  const customOpenByQuestionId =
    customOpenState.requestId === requestId ? customOpenState.byQuestionId : {};
  const autoFocusQuestionId =
    customOpenState.requestId === requestId ? customOpenState.autoFocusQuestionId : null;
  const customInputVisible = activeQuestion
    ? isCustomAnswerInputVisible({
        question: activeQuestion,
        draft: activeDraft,
        explicitlyOpen: Boolean(customOpenByQuestionId[activeQuestion.id]),
      })
    : false;

  const contextExpanded = contextState.requestId === requestId ? contextState.expanded : false;
  const contextAutoFocus = contextState.requestId === requestId ? contextState.autoFocus : false;
  const hasAdditionalContext =
    normalizePendingUserInputAdditionalContext(props.additionalContext) !== undefined;

  const activeAutoSubmitConfirm =
    !props.collapsed && autoSubmitConfirm !== null && autoSubmitConfirm.requestId === requestId
      ? autoSubmitConfirm
      : null;
  const isAutoSubmitting = activeAutoSubmitConfirm !== null;

  const answeredCount = countAnsweredPendingUserInputQuestions(questions, props.drafts);
  const activeQuestionAnswered = activeQuestion
    ? isPendingUserInputQuestionAnswered(activeQuestion, activeDraft)
    : false;
  const nextUnansweredIndex = findNextUnansweredQuestionIndex(questions, props.drafts, activeIndex);
  const recommendedOptionForActive = activeQuestion
    ? getRecommendedOptionValue(activeQuestion)
    : null;

  const navigateToStep = useCallback(
    (nextIndex: number) => {
      cancelPendingAutoSubmit();
      const clamped = clampPendingUserInputStepIndex(nextIndex, questionCount);
      setStepState({ requestId, index: clamped });
      setCustomOpenState((current) =>
        current.requestId === requestId
          ? { ...current, autoFocusQuestionId: null }
          : { requestId, byQuestionId: {}, autoFocusQuestionId: null },
      );
      bodyScrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    [cancelPendingAutoSubmit, questionCount, requestId],
  );

  const applyStepperTransition = useCallback(
    (question: ThreadUserInputQuestion, transition: PendingUserInputStepTransition) => {
      props.onApplyDrafts(requestId, transition.nextDrafts);
      if (transition.kind === "advance") {
        navigateToStep(transition.nextIndex);
        return;
      }
      if (transition.kind === "auto-submit") {
        Keyboard.dismiss();
        setAutoSubmitConfirm({
          requestId,
          questionId: question.id,
          optionValue: transition.selectedOptionValue,
        });
        const answersToSubmit = transition.answers;
        const additionalContext = props.additionalContext;
        clearAutoSubmitTimer();
        const timer = setTimeout(() => {
          autoSubmitTimerRef.current = null;
          setAutoSubmitConfirm(null);
          void props.onSubmit({
            answers: answersToSubmit,
            additionalContext,
          });
        }, USER_INPUT_AUTO_SUBMIT_DELAY_MS);
        autoSubmitTimerRef.current = { requestId, timer };
      }
    },
    [clearAutoSubmitTimer, navigateToStep, props, requestId],
  );

  const handleSelectOption = (optionValue: string) => {
    if (!activeQuestion || responseDisabled) {
      return;
    }
    cancelPendingAutoSubmit();
    applyStepperTransition(
      activeQuestion,
      resolveOptionSelectionTransition({
        questions,
        drafts: props.drafts,
        activeIndex,
        optionValue,
        customInputOpen: customInputVisible,
        contextExpanded,
        additionalContext: props.additionalContext,
        canAutoSubmit,
      }),
    );
  };

  const handleSkipQuestion = () => {
    if (!activeQuestion || responseDisabled) {
      return;
    }
    cancelPendingAutoSubmit();
    const transition = resolveSkipQuestionTransition({
      questions,
      drafts: props.drafts,
      activeIndex,
      customInputOpen: customInputVisible,
      contextExpanded,
      additionalContext: props.additionalContext,
      canAutoSubmit,
    });
    if (!transition) {
      return;
    }
    setCustomOpenState((current) => ({
      requestId,
      byQuestionId: {
        ...(current.requestId === requestId ? current.byQuestionId : {}),
        [activeQuestion.id]: false,
      },
      autoFocusQuestionId: null,
    }));
    applyStepperTransition(activeQuestion, transition);
  };

  const handleOpenCustomAnswer = () => {
    if (!activeQuestion || responseDisabled) {
      return;
    }
    cancelPendingAutoSubmit();
    setCustomOpenState((current) => ({
      requestId,
      byQuestionId: {
        ...(current.requestId === requestId ? current.byQuestionId : {}),
        [activeQuestion.id]: true,
      },
      autoFocusQuestionId: activeQuestion.id,
    }));
  };

  const handleCloseCustomAnswer = () => {
    if (!activeQuestion) {
      return;
    }
    cancelPendingAutoSubmit();
    Keyboard.dismiss();
    if ((activeDraft?.customAnswer ?? "").length > 0) {
      props.onChangeCustomAnswer(requestId, activeQuestion.id, "");
    }
    setCustomOpenState((current) => ({
      requestId,
      byQuestionId: {
        ...(current.requestId === requestId ? current.byQuestionId : {}),
        [activeQuestion.id]: false,
      },
      autoFocusQuestionId: null,
    }));
  };

  const handleToggleAdditionalContext = () => {
    cancelPendingAutoSubmit();
    setContextState((current) => {
      const nextExpanded = current.requestId === requestId ? !current.expanded : true;
      if (!nextExpanded) {
        Keyboard.dismiss();
      }
      return { requestId, expanded: nextExpanded, autoFocus: nextExpanded };
    });
  };

  const handleManualSubmit = () => {
    cancelPendingAutoSubmit();
    Keyboard.dismiss();
    void props.onSubmit({
      ...(props.answers ? { answers: props.answers } : {}),
      additionalContext: props.additionalContext,
    });
  };

  const handleCustomInputSubmitEditing = () => {
    if (responseDisabled || isAutoSubmitting) {
      return;
    }
    if (activeQuestionAnswered && nextUnansweredIndex !== -1) {
      navigateToStep(nextUnansweredIndex);
      return;
    }
    if (props.canOperateThread && props.answers !== null && !contextExpanded) {
      handleManualSubmit();
    }
  };

  const handleToggleCollapsed = () => {
    cancelPendingAutoSubmit();
    props.onToggleCollapsed();
  };

  const handleDismiss = () => {
    cancelPendingAutoSubmit();
    Keyboard.dismiss();
    void props.onDismiss();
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
    activeQuestion,
    questionCount,
    activeQuestionAnswered,
    nextUnansweredIndex,
    customInputVisible,
    hasCompleteAnswers: props.answers !== null,
    canOperateThread: props.canOperateThread,
    responseDisabled,
    isAutoSubmitting,
  });

  // On iOS the card stays MOUNTED while collapsed (hidden via the animated
  // style): expanding animates existing views on the UI thread the same
  // frame the host starts the progress timing, instead of paying a React
  // mount + layout before anything moves.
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
        accessibilityLabel={`Expand user input, ${questionCount} question${
          questionCount === 1 ? "" : "s"
        }`}
        onPress={handleToggleCollapsed}
        className="min-h-10 flex-1 flex-row items-center gap-2 active:opacity-70"
      >
        <Text className="font-t3-bold text-2xs uppercase tracking-[1.1px] text-foreground-secondary">
          User input needed
        </Text>
        <Text className="font-sans text-xs tabular-nums text-foreground-muted">
          {questionCount > 1 ? `${answeredCount}/${questionCount} answered` : "1 question"}
        </Text>
        <View className="flex-1" />
        <SymbolView
          name="chevron.up"
          size={12}
          tintColorClassName="accent-icon-subtle"
          type="monochrome"
        />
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
      className="gap-2.5 overflow-hidden rounded-[20px] border border-border bg-card-alt p-4"
      style={
        EXPANDED_CARD_IS_OVERLAY
          ? [{ maxHeight: props.maxHeight }, cardAnimatedStyle]
          : { maxHeight: props.maxHeight }
      }
    >
      <View className="flex-row items-center gap-1.5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Collapse user input"
          hitSlop={6}
          onPress={handleToggleCollapsed}
          className="min-h-8 min-w-0 flex-1 flex-row items-center gap-1.5 active:opacity-70"
        >
          <Text
            numberOfLines={1}
            className="min-w-0 shrink font-t3-medium text-xs tabular-nums text-foreground-secondary"
          >
            {questionCount > 1
              ? `Question ${activeIndex + 1} of ${questionCount}${activeQuestion?.header ? ` · ${activeQuestion.header}` : ""}`
              : activeQuestion?.header || "Question"}
          </Text>
          <SymbolView
            name="chevron.down"
            size={12}
            tintColorClassName="accent-icon-subtle"
            type="monochrome"
          />
        </Pressable>

        <View className="shrink-0 flex-row items-center gap-0.5">
          {questionCount > 1 ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous question"
                disabled={isResponding || activeIndex <= 0}
                hitSlop={6}
                onPress={() => navigateToStep(activeIndex - 1)}
                className={cn(
                  "h-8 w-8 items-center justify-center rounded-md active:opacity-70",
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
                  "h-8 w-8 items-center justify-center rounded-md active:opacity-70",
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
            </>
          ) : null}
          {recommendedOptionForActive !== null && canRespond ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip question using recommended option"
              disabled={responseDisabled || isAutoSubmitting}
              hitSlop={6}
              onPress={handleSkipQuestion}
              className={cn(
                "min-h-8 items-center justify-center rounded-md px-2 py-1 active:opacity-70",
                (responseDisabled || isAutoSubmitting) && "opacity-40",
              )}
            >
              <Text className="font-t3-medium text-xs text-foreground-secondary">Skip</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <PendingUserInputStepPills
        questions={questions}
        drafts={props.drafts}
        activeIndex={activeIndex}
        disabled={isResponding}
        onSelectStep={navigateToStep}
      />

      <ScrollView
        ref={bodyScrollRef}
        bounces={false}
        className="min-h-0"
        contentContainerClassName="gap-2.5 pb-1"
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
            disabled={responseDisabled || isAutoSubmitting}
            confirmedOptionValue={
              activeAutoSubmitConfirm?.questionId === activeQuestion.id
                ? activeAutoSubmitConfirm.optionValue
                : null
            }
            customInputVisible={customInputVisible}
            autoFocusCustom={autoFocusQuestionId === activeQuestion.id}
            hasNextUnanswered={nextUnansweredIndex !== -1}
            onSelectOption={handleSelectOption}
            onOpenCustomAnswer={handleOpenCustomAnswer}
            onCloseCustomAnswer={handleCloseCustomAnswer}
            onChangeCustomAnswer={(value) => {
              cancelPendingAutoSubmit();
              props.onChangeCustomAnswer(requestId, activeQuestion.id, value);
            }}
            onSubmitEditingCustom={handleCustomInputSubmitEditing}
            onInputFocusChange={props.onInputFocusChange}
          />
        ) : null}
      </ScrollView>

      <PendingUserInputFooter
        canOperateThread={props.canOperateThread}
        disabled={responseDisabled || isAutoSubmitting}
        dismissDisabled={isResponding || isAutoSubmitting}
        dismissible={props.pendingUserInput.dismissible}
        additionalContext={props.additionalContext}
        hasAdditionalContext={hasAdditionalContext}
        contextExpanded={contextExpanded}
        contextAutoFocus={contextAutoFocus}
        primaryAction={primaryAction}
        onToggleAdditionalContext={handleToggleAdditionalContext}
        onChangeAdditionalContext={(value) => {
          cancelPendingAutoSubmit();
          props.onChangeAdditionalContext(requestId, value);
        }}
        onPressPrimary={() => {
          if (primaryAction?.kind === "next") {
            navigateToStep(nextUnansweredIndex);
          } else {
            handleManualSubmit();
          }
        }}
        onDismiss={handleDismiss}
        onInputFocusChange={props.onInputFocusChange}
      />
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
