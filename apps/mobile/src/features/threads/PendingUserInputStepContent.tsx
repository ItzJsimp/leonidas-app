import type { RuntimeRequestId } from "@t3tools/contracts";
import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import { useEffect, useEffectEvent, useRef } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import {
  buildPendingUserInputAnswers,
  isPendingUserInputDraftSkipped,
  isPendingUserInputOptionSelected,
  type PendingUserInputDraftAnswer,
} from "../../lib/threadActivity";
import { QuestionAttachments } from "./QuestionAttachments";
import {
  isPendingUserInputQuestionAnswered,
  type PendingUserInputPrimaryAction,
} from "../../lib/pendingUserInputStepper";

function summarizeDraftForReview(
  question: ThreadUserInputQuestion,
  draft: PendingUserInputDraftAnswer | undefined,
): { text: string; muted: boolean } {
  if (isPendingUserInputDraftSkipped(draft)) {
    return { text: "Skipped", muted: true };
  }
  const resolved = buildPendingUserInputAnswers([question], draft ? { [question.id]: draft } : {});
  const answer = resolved?.[question.id];
  if (answer === undefined) {
    return { text: "Unanswered", muted: true };
  }
  const presentation = deriveUserQuestionPresentation(question);
  const labelForValue = (val: string) =>
    presentation.options.find((opt) => opt.value === val)?.label ?? val;
  if (Array.isArray(answer)) {
    return { text: answer.map(labelForValue).join(", "), muted: false };
  }
  return { text: labelForValue(String(answer)), muted: false };
}

/** Top flush 3px segmented progress rail with 44px touch hit area and 4 non-color-only states. */
export function PendingUserInputStepPills(props: {
  readonly questions: ReadonlyArray<ThreadUserInputQuestion>;
  readonly drafts: Record<string, PendingUserInputDraftAnswer>;
  readonly activeIndex: number;
  readonly disabled: boolean;
  readonly onSelectStep: (index: number) => void;
}) {
  if (props.questions.length <= 1) {
    return null;
  }

  return (
    <View className="-mb-7 flex-row gap-1">
      {props.questions.map((question, index) => {
        const isActive = index === props.activeIndex;
        const draft = props.drafts[question.id];
        const isSkipped = isPendingUserInputDraftSkipped(draft);
        const isAnswered = !isSkipped && isPendingUserInputQuestionAnswered(question, draft);
        const stateDesc = isActive
          ? "current"
          : isSkipped
            ? "skipped"
            : isAnswered
              ? "answered"
              : "pending";
        return (
          <Pressable
            key={question.id}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive, disabled: props.disabled }}
            accessibilityLabel={`Step ${index + 1} of ${props.questions.length}${
              question.header ? `, ${question.header}` : ""
            }, ${stateDesc}`}
            disabled={props.disabled}
            onPress={() => props.onSelectStep(index)}
            className="h-11 flex-1 justify-start pt-0 active:opacity-80"
          >
            {isActive ? (
              <View className="h-[4px] w-full bg-foreground" />
            ) : isSkipped ? (
              <View className="h-[3px] w-full flex-row gap-1 overflow-hidden">
                <View className="h-[3px] flex-1 bg-foreground-muted/60" />
                <View className="h-[3px] flex-1 bg-foreground-muted/60" />
                <View className="h-[3px] flex-1 bg-foreground-muted/60" />
                <View className="h-[3px] flex-1 bg-foreground-muted/60" />
              </View>
            ) : isAnswered ? (
              <View className="h-[3px] w-full bg-prominent-action" />
            ) : (
              <View className="h-[2px] w-full bg-foreground-muted/35" />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function PendingUserInputQuestionBody(props: {
  readonly requestId: RuntimeRequestId;
  readonly question: ThreadUserInputQuestion;
  readonly questions: ReadonlyArray<ThreadUserInputQuestion>;
  readonly draft: PendingUserInputDraftAnswer | undefined;
  readonly disabled: boolean;
  readonly confirmedOptionValue: string | null;
  readonly onSelectOption: (optionValue: string) => void;
}) {
  const presentation = deriveUserQuestionPresentation(props.question);

  return (
    <View className="gap-2">
      <Text className="font-t3-medium text-[15px] leading-[21px] text-foreground">
        {presentation.question}
      </Text>
      {props.question.multiSelect ? (
        <Text className="font-sans text-xs text-foreground-muted">Select one or more options</Text>
      ) : null}

      {presentation.options.length > 0 ? (
        <View className="gap-1.5">
          {presentation.options.map((option, index) => {
            const optionValue = option.value;
            const selected = isPendingUserInputOptionSelected(
              props.question,
              props.draft,
              optionValue,
            );
            const highlighted = selected || props.confirmedOptionValue === optionValue;
            const description =
              option.description !== option.label ? option.description : undefined;
            return (
              <Pressable
                key={optionValue}
                accessibilityRole={props.question.multiSelect ? "checkbox" : "radio"}
                accessibilityState={{ checked: highlighted, disabled: props.disabled }}
                disabled={props.disabled}
                className={cn(
                  "min-h-11 w-full flex-row items-start gap-2.5 rounded-xl border px-3 py-2.5 active:opacity-80",
                  highlighted
                    ? "border-prominent-action bg-prominent-action/12"
                    : "border-border bg-input",
                )}
                onPress={() => props.onSelectOption(optionValue)}
              >
                <View
                  className={cn(
                    "mt-0.5 h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                    highlighted
                      ? "border-prominent-action bg-prominent-action"
                      : "border-border bg-card",
                  )}
                >
                  {props.question.multiSelect && highlighted ? (
                    <SymbolView
                      name="checkmark"
                      size={11}
                      tintColorClassName="accent-prominent-action-foreground"
                      type="monochrome"
                    />
                  ) : (
                    <Text
                      className={cn(
                        "font-mono text-[11px] font-semibold tabular-nums",
                        highlighted
                          ? "text-prominent-action-foreground"
                          : "text-foreground-secondary",
                      )}
                    >
                      {index + 1}
                    </Text>
                  )}
                </View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <View className="flex-row flex-wrap items-center gap-1.5">
                    <Text className="font-t3-bold text-sm text-foreground">{option.label}</Text>
                    {option.recommended ? (
                      <View className="rounded-full bg-prominent-action px-2 py-0.5">
                        <Text className="font-t3-bold text-[11px] text-prominent-action-foreground">
                          Recommended
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  {description ? (
                    <Text className="font-sans text-xs leading-[17px] text-foreground-muted">
                      {description}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export function PendingUserInputReviewDrawer(props: {
  readonly questions: ReadonlyArray<ThreadUserInputQuestion>;
  readonly drafts: Record<string, PendingUserInputDraftAnswer>;
  readonly onSelectStep: (index: number) => void;
}) {
  return (
    <View className="mx-3.5 mb-2.5 gap-1 rounded-xl border border-border bg-card p-2">
      {props.questions.map((question, index) => {
        const summary = summarizeDraftForReview(question, props.drafts[question.id]);
        const topic = question.header || `Question ${index + 1}`;
        return (
          <Pressable
            key={question.id}
            accessibilityRole="button"
            accessibilityLabel={`Jump to question ${index + 1}: ${topic}`}
            onPress={() => props.onSelectStep(index)}
            className="min-h-9 flex-row items-center justify-between gap-2 rounded-lg px-2 py-1 active:bg-subtle"
          >
            <Text className="shrink-0 font-sans text-xs tabular-nums text-foreground-muted">
              {index + 1}. {topic}
            </Text>
            <Text
              numberOfLines={1}
              className={cn(
                "min-w-0 flex-1 text-right font-t3-medium text-xs",
                summary.muted ? "text-foreground-muted" : "text-foreground",
              )}
            >
              {summary.text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MergedComposerInput(props: {
  readonly value: string;
  readonly placeholder: string;
  readonly disabled: boolean;
  readonly isNoteMode: boolean;
  readonly returnKeyType: "next" | "done";
  readonly onChangeText: (value: string) => void;
  readonly onSubmitEditing: () => void;
  readonly onInputFocusChange?: ((focused: boolean) => void) | undefined;
}) {
  const focusedRef = useRef(false);
  const onInputFocusChange = props.onInputFocusChange;
  const releaseFocus = useEffectEvent(() => {
    if (focusedRef.current) {
      onInputFocusChange?.(false);
    }
  });
  useEffect(() => () => releaseFocus(), []);

  return (
    <View className="flex-row items-center gap-2">
      <SymbolView
        name="pencil"
        size={14}
        tintColorClassName={
          props.value.trim().length > 0 ? "accent-prominent-action" : "accent-icon-muted"
        }
        type="monochrome"
      />
      {props.isNoteMode ? (
        <View className="rounded-md border border-border bg-card px-1.5 py-0.5">
          <Text className="font-t3-medium text-[11px] text-foreground">Note</Text>
        </View>
      ) : null}
      <TextInput
        value={props.value}
        editable={!props.disabled}
        multiline
        returnKeyType={props.returnKeyType}
        submitBehavior="blurAndSubmit"
        onChangeText={props.onChangeText}
        onSubmitEditing={props.onSubmitEditing}
        onFocus={() => {
          focusedRef.current = true;
          onInputFocusChange?.(true);
        }}
        onBlur={() => {
          focusedRef.current = false;
          onInputFocusChange?.(false);
        }}
        placeholder={props.placeholder}
        className="max-h-20 min-h-8 flex-1 py-1 font-sans text-sm text-foreground"
      />
    </View>
  );
}

export function PendingUserInputFooter(props: {
  readonly requestId: RuntimeRequestId;
  readonly question: ThreadUserInputQuestion;
  readonly questions: ReadonlyArray<ThreadUserInputQuestion>;
  readonly draft: PendingUserInputDraftAnswer | undefined;
  readonly canOperateThread: boolean;
  readonly disabled: boolean;
  readonly isNoteMode: boolean;
  readonly additionalContext: string;
  readonly statusLabel: string;
  readonly showReviewToggle: boolean;
  readonly reviewOpen: boolean;
  readonly hasNextUnanswered: boolean;
  readonly primaryAction: PendingUserInputPrimaryAction | null;
  readonly onToggleReview: () => void;
  readonly onChangeCustomAnswer: (value: string) => void;
  readonly onChangeAdditionalContext: (value: string) => void;
  readonly onSubmitEditing: () => void;
  readonly onPressPrimary: () => void;
  readonly onInputFocusChange?: ((focused: boolean) => void) | undefined;
}) {
  const composerValue = props.isNoteMode
    ? props.additionalContext
    : (props.draft?.customAnswer ?? "");
  const isTyping = composerValue.trim().length > 0;
  const placeholder = props.isNoteMode
    ? props.question.allowCustomAnswer === false
      ? "Add a note with your choice (optional)..."
      : "Add a note (optional)..."
    : "Type your own answer...";
  const useQuestionAttachments =
    !props.isNoteMode &&
    props.question.allowCustomAnswer !== false &&
    (props.question.initialAnswer !== undefined || (props.draft?.attachmentCount ?? 0) > 0);

  return (
    <View
      className={cn(
        "gap-2 border-t px-3.5 py-2.5",
        isTyping
          ? "border-prominent-action/45 bg-prominent-action/8"
          : "border-border bg-subtle/60",
      )}
    >
      {useQuestionAttachments ? (
        <QuestionAttachments
          requestId={props.requestId}
          question={props.question}
          questions={props.questions}
          disabled={props.disabled}
          value={props.draft?.customAnswer ?? ""}
          autoFocus={false}
          returnKeyType={props.hasNextUnanswered ? "next" : "done"}
          onSubmitEditing={props.onSubmitEditing}
          onChangeText={props.onChangeCustomAnswer}
          onInputFocusChange={props.onInputFocusChange}
        />
      ) : (
        <MergedComposerInput
          value={composerValue}
          placeholder={placeholder}
          disabled={props.disabled}
          isNoteMode={props.isNoteMode}
          returnKeyType={props.hasNextUnanswered ? "next" : "done"}
          onChangeText={
            props.isNoteMode ? props.onChangeAdditionalContext : props.onChangeCustomAnswer
          }
          onSubmitEditing={props.onSubmitEditing}
          onInputFocusChange={props.onInputFocusChange}
        />
      )}

      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <Text
            numberOfLines={1}
            className="min-w-0 shrink font-sans text-xs tabular-nums text-foreground-muted"
          >
            {props.statusLabel}
          </Text>
          {props.showReviewToggle ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={props.reviewOpen ? "Hide answer summary" : "Review answers"}
              accessibilityState={{ expanded: props.reviewOpen }}
              hitSlop={8}
              onPress={props.onToggleReview}
              className="min-h-8 justify-center rounded-md px-1.5 active:opacity-70"
            >
              <Text className="font-t3-medium text-xs text-foreground">
                {props.reviewOpen ? "Hide" : "Review"}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {props.primaryAction ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={props.primaryAction.label}
            disabled={!props.primaryAction.enabled}
            onPress={props.onPressPrimary}
            className={cn(
              "min-h-9 shrink-0 items-center justify-center rounded-lg px-3.5 py-1.5 active:opacity-80",
              props.primaryAction.kind === "submit" ? "bg-primary" : "bg-foreground",
              !props.primaryAction.enabled && "opacity-45",
            )}
          >
            <Text
              className={cn(
                "font-t3-bold text-xs",
                props.primaryAction.kind === "submit"
                  ? "text-primary-foreground"
                  : "text-background",
              )}
            >
              {props.primaryAction.label}
            </Text>
          </Pressable>
        ) : (
          <View
            accessibilityElementsHidden
            className="h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card opacity-55"
          >
            <SymbolView
              name="arrow.up"
              size={13}
              tintColorClassName="accent-icon-muted"
              type="monochrome"
            />
          </View>
        )}
      </View>

      {!props.canOperateThread ? (
        <Text className="font-sans text-xs text-foreground-tertiary">
          This connection cannot submit answers.
        </Text>
      ) : null}
    </View>
  );
}
