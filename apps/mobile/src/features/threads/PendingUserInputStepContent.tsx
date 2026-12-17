import type { RuntimeRequestId } from "@t3tools/contracts";
import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import { useEffect, useEffectEvent, useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/cn";
import {
  isPendingUserInputOptionSelected,
  type PendingUserInputDraftAnswer,
} from "../../lib/threadActivity";
import { QuestionAttachments } from "./QuestionAttachments";
import { isPendingUserInputQuestionAnswered } from "./pendingUserInputStepper";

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
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      className="shrink-0"
      contentContainerClassName="flex-row items-center gap-1.5"
    >
      {props.questions.map((question, index) => {
        const isActive = index === props.activeIndex;
        const isAnswered = isPendingUserInputQuestionAnswered(question, props.drafts[question.id]);
        return (
          <Pressable
            key={question.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`Question ${index + 1}: ${question.header}${
              isAnswered ? ", answered" : ""
            }`}
            disabled={props.disabled}
            hitSlop={4}
            onPress={() => props.onSelectStep(index)}
            className={cn(
              "min-h-9 flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 active:opacity-70",
              isActive
                ? "border-prominent-action bg-prominent-action"
                : isAnswered
                  ? "border-border bg-card"
                  : "border-border bg-subtle",
            )}
          >
            {isAnswered ? (
              <SymbolView
                name="checkmark"
                size={11}
                tintColorClassName={isActive ? "accent-prominent-action-foreground" : "accent-icon"}
                type="monochrome"
              />
            ) : null}
            <Text
              className={cn(
                "text-xs tabular-nums",
                isActive
                  ? "font-t3-bold text-prominent-action-foreground"
                  : isAnswered
                    ? "font-t3-medium text-foreground"
                    : "font-t3-medium text-foreground-muted",
              )}
            >
              Q{index + 1}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function PendingUserInputQuestionBody(props: {
  readonly requestId: RuntimeRequestId;
  readonly question: ThreadUserInputQuestion;
  readonly questions: ReadonlyArray<ThreadUserInputQuestion>;
  readonly draft: PendingUserInputDraftAnswer | undefined;
  readonly disabled: boolean;
  readonly confirmedOptionValue: string | null;
  readonly customInputVisible: boolean;
  readonly autoFocusCustom: boolean;
  readonly hasNextUnanswered: boolean;
  readonly onSelectOption: (optionValue: string) => void;
  readonly onOpenCustomAnswer: () => void;
  readonly onCloseCustomAnswer: () => void;
  readonly onChangeCustomAnswer: (value: string) => void;
  readonly onSubmitEditingCustom: () => void;
  readonly onInputFocusChange?: ((focused: boolean) => void) | undefined;
}) {
  const presentation = deriveUserQuestionPresentation(props.question);
  const canHideCustomAnswer =
    presentation.options.length > 0 &&
    props.question.initialAnswer === undefined &&
    (props.draft?.attachmentCount ?? 0) === 0;

  return (
    <View className="gap-2 pt-0.5">
      <Text className="font-t3-bold text-xs uppercase tracking-[1px] text-foreground-muted">
        {props.question.header}
      </Text>
      <Text className="font-sans text-base leading-snug text-foreground">
        {presentation.question}
      </Text>
      {props.question.multiSelect ? (
        <Text className="font-sans text-xs text-foreground-muted">Select one or more options</Text>
      ) : null}

      {presentation.options.length > 0 ? (
        <View className="gap-2">
          {presentation.options.map((option) => {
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
                  "min-h-12 w-full rounded-2xl border px-3.5 py-3 active:opacity-80",
                  highlighted ? "border-primary bg-card" : "border-border bg-input",
                )}
                onPress={() => props.onSelectOption(optionValue)}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <View className="flex-row items-center gap-2">
                    <Text
                      className={cn(
                        "min-w-0 flex-1 font-t3-bold text-sm",
                        highlighted ? "text-foreground" : "text-foreground-secondary",
                      )}
                    >
                      {option.letter} · {option.label}
                    </Text>
                    {option.recommended ? (
                      <View className="rounded-full bg-prominent-action px-2 py-0.5">
                        <Text className="font-t3-bold text-2xs text-prominent-action-foreground">
                          Recommended
                        </Text>
                      </View>
                    ) : null}
                    {highlighted ? (
                      <View className="h-5 w-5 items-center justify-center rounded-full bg-primary">
                        <SymbolView
                          name="checkmark"
                          size={11}
                          tintColorClassName="accent-primary-foreground"
                          type="monochrome"
                        />
                      </View>
                    ) : props.question.multiSelect ? (
                      <View className="h-5 w-5 rounded-md border border-input-border" />
                    ) : null}
                  </View>
                  {description ? (
                    <Text className="font-sans text-sm leading-5 text-foreground-muted">
                      {description}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {props.question.allowCustomAnswer !== false ? (
        props.customInputVisible ? (
          <View className="gap-2 rounded-2xl border border-border bg-card p-3">
            {canHideCustomAnswer ? (
              <View className="flex-row items-center justify-between gap-2">
                <Text className="font-t3-medium text-xs text-foreground-secondary">
                  Type your own
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hide custom answer input"
                  hitSlop={6}
                  onPress={props.onCloseCustomAnswer}
                  className="rounded-full px-2 py-1 active:opacity-70"
                >
                  <Text className="font-t3-medium text-xs text-foreground-muted">Hide</Text>
                </Pressable>
              </View>
            ) : null}
            <QuestionAttachments
              requestId={props.requestId}
              question={props.question}
              questions={props.questions}
              disabled={props.disabled}
              value={props.draft?.customAnswer ?? ""}
              autoFocus={props.autoFocusCustom}
              returnKeyType={props.hasNextUnanswered ? "next" : "done"}
              onSubmitEditing={props.onSubmitEditingCustom}
              onChangeText={props.onChangeCustomAnswer}
              onInputFocusChange={props.onInputFocusChange}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Type your own answer"
            disabled={props.disabled}
            onPress={props.onOpenCustomAnswer}
            className="min-h-12 w-full flex-row items-center gap-2.5 rounded-2xl border border-dashed border-input-border bg-input px-3.5 py-3 active:opacity-70"
          >
            <SymbolView
              name="pencil"
              size={15}
              tintColorClassName="accent-icon-muted"
              type="monochrome"
            />
            <Text className="font-t3-medium text-sm text-foreground-secondary">Type your own</Text>
          </Pressable>
        )
      ) : null}
    </View>
  );
}

function AdditionalContextInput(props: {
  readonly value: string;
  readonly disabled: boolean;
  readonly autoFocus: boolean;
  readonly onChangeText: (value: string) => void;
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
    <TextInput
      value={props.value}
      autoFocus={props.autoFocus}
      editable={!props.disabled}
      multiline
      returnKeyType="done"
      submitBehavior="blurAndSubmit"
      onChangeText={props.onChangeText}
      onFocus={() => {
        focusedRef.current = true;
        onInputFocusChange?.(true);
      }}
      onBlur={() => {
        focusedRef.current = false;
        onInputFocusChange?.(false);
      }}
      placeholder="Add context for all questions (optional)"
      className="max-h-24 min-h-[44px] rounded-xl border border-input-border bg-input px-3 py-2.5 font-sans text-sm text-foreground"
    />
  );
}

export function PendingUserInputFooter(props: {
  readonly canOperateThread: boolean;
  readonly disabled: boolean;
  readonly dismissDisabled: boolean;
  readonly dismissible: boolean;
  readonly additionalContext: string;
  readonly hasAdditionalContext: boolean;
  readonly contextExpanded: boolean;
  readonly contextAutoFocus: boolean;
  readonly canSkipQuestion: boolean;
  readonly canUseRecommended: boolean;
  readonly primaryAction: {
    readonly kind: "next" | "submit";
    readonly label: string;
    readonly enabled: boolean;
  } | null;
  readonly onToggleAdditionalContext: () => void;
  readonly onChangeAdditionalContext: (value: string) => void;
  readonly onSkipQuestion: () => void;
  readonly onUseRecommended: () => void;
  readonly onPressPrimary: () => void;
  readonly onDismiss: () => void;
  readonly onInputFocusChange?: ((focused: boolean) => void) | undefined;
}) {
  return (
    <>
      {props.contextExpanded ? (
        <AdditionalContextInput
          value={props.additionalContext}
          disabled={props.disabled}
          autoFocus={props.contextAutoFocus}
          onChangeText={props.onChangeAdditionalContext}
          onInputFocusChange={props.onInputFocusChange}
        />
      ) : null}

      <View className="flex-row flex-wrap items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            props.contextExpanded
              ? "Hide additional context"
              : props.hasAdditionalContext
                ? "Edit additional context"
                : "Add context for all questions"
          }
          accessibilityState={{ expanded: props.contextExpanded }}
          disabled={props.disabled}
          onPress={props.onToggleAdditionalContext}
          className={cn(
            "min-h-11 flex-row items-center gap-1.5 rounded-full border px-3.5 py-2 active:opacity-70",
            props.contextExpanded || props.hasAdditionalContext
              ? "border-foreground-secondary bg-card"
              : "border-border bg-subtle",
          )}
        >
          <SymbolView
            name={
              props.contextExpanded
                ? "chevron.down"
                : props.hasAdditionalContext
                  ? "checkmark"
                  : "plus"
            }
            size={12}
            tintColorClassName={
              props.contextExpanded || props.hasAdditionalContext
                ? "accent-icon"
                : "accent-icon-muted"
            }
            type="monochrome"
          />
          <Text
            className={cn(
              "font-t3-medium text-xs",
              props.contextExpanded || props.hasAdditionalContext
                ? "text-foreground"
                : "text-foreground-secondary",
            )}
          >
            {props.contextExpanded
              ? "Hide context"
              : props.hasAdditionalContext
                ? "Context added"
                : "Add context"}
          </Text>
        </Pressable>

        {props.canSkipQuestion ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip question using recommended option"
            disabled={props.disabled}
            onPress={props.onSkipQuestion}
            className="min-h-11 flex-row items-center justify-center rounded-full border border-border bg-subtle px-3.5 py-2 active:opacity-70"
          >
            <Text className="font-t3-medium text-xs text-foreground-secondary">Skip</Text>
          </Pressable>
        ) : null}

        {props.canUseRecommended ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Use recommended answers for remaining questions and submit"
            disabled={!props.canOperateThread || props.disabled}
            onPress={props.onUseRecommended}
            className={cn(
              "min-h-11 flex-row items-center justify-center rounded-full border border-border bg-subtle px-3.5 py-2 active:opacity-70",
              (!props.canOperateThread || props.disabled) && "opacity-50",
            )}
          >
            <Text className="font-t3-medium text-xs text-foreground">Use recommended</Text>
          </Pressable>
        ) : null}
      </View>

      {props.primaryAction ? (
        <Button
          label={props.primaryAction.label}
          fullWidth
          tone={props.primaryAction.enabled ? "primary" : "secondary"}
          disabled={!props.primaryAction.enabled}
          onPress={props.onPressPrimary}
        />
      ) : null}

      {props.dismissible ? (
        <Button
          label="Dismiss without answering"
          tone="text"
          disabled={props.dismissDisabled}
          onPress={props.onDismiss}
        />
      ) : null}

      {!props.canOperateThread ? (
        <Text className="font-sans text-xs text-foreground-tertiary">
          This connection cannot submit answers.
        </Text>
      ) : null}
    </>
  );
}
