import type { RuntimeRequestId } from "@t3tools/contracts";
import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { deriveUserQuestionPresentation } from "@t3tools/client-runtime/state/user-question-presentation";
import { useEffect, useEffectEvent, useRef } from "react";
import { Pressable, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/cn";
import {
  isPendingUserInputOptionSelected,
  type PendingUserInputDraftAnswer,
} from "../../lib/threadActivity";
import { QuestionAttachments } from "./QuestionAttachments";
import { isPendingUserInputQuestionAnswered } from "../../lib/pendingUserInputStepper";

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
    <View className="flex-row flex-wrap items-center gap-1.5">
      {props.questions.map((question, index) => {
        const isActive = index === props.activeIndex;
        const isAnswered = isPendingUserInputQuestionAnswered(question, props.drafts[question.id]);
        return (
          <Pressable
            key={question.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`Question ${index + 1}${question.header ? `: ${question.header}` : ""}${
              isAnswered ? ", answered" : ""
            }`}
            disabled={props.disabled}
            hitSlop={8}
            onPress={() => props.onSelectStep(index)}
            className="h-5 items-center justify-center px-0.5 active:opacity-70"
          >
            <View
              className={cn(
                "h-1.5 rounded-full",
                isActive
                  ? "w-4 bg-foreground"
                  : isAnswered
                    ? "w-1.5 bg-prominent-action"
                    : "w-1.5 bg-border",
              )}
            />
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
      placeholder="Add a message with your answers (optional)"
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
  readonly primaryAction: {
    readonly kind: "next" | "submit";
    readonly label: string;
    readonly enabled: boolean;
  } | null;
  readonly onToggleAdditionalContext: () => void;
  readonly onChangeAdditionalContext: (value: string) => void;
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
              ? "Hide message input"
              : props.hasAdditionalContext
                ? "Edit message"
                : "Add a message for all questions"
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
              ? "Hide message"
              : props.hasAdditionalContext
                ? "Message added"
                : "Add message"}
          </Text>
        </Pressable>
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
