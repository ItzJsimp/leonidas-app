import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { describe, expect, it } from "vite-plus/test";

import {
  areAllPendingUserInputQuestionsAnswered,
  buildPendingUserInputSubmitPayload,
  clampPendingUserInputStepIndex,
  countAnsweredPendingUserInputQuestions,
  derivePendingUserInputPrimaryAction,
  findNextUnansweredQuestionIndex,
  getRecommendedOptionValue,
  isCustomAnswerInputVisible,
  normalizePendingUserInputAdditionalContext,
  resolveOptionSelectionTransition,
  resolveSkipQuestionTransition,
  resolveUseRecommendedAnswers,
  shouldPauseAutoSubmit,
} from "./pendingUserInputStepper";

function makeQuestion(
  overrides: Partial<ThreadUserInputQuestion> & { readonly id: string },
): ThreadUserInputQuestion {
  return {
    header: overrides.id.toUpperCase(),
    question: `Pick ${overrides.id}`,
    options: [
      { label: "First", description: "First option", value: "first" },
      { label: "Second (Recommended)", description: "Second option", value: "second" },
    ],
    multiSelect: false,
    allowCustomAnswer: true,
    ...overrides,
  };
}

describe("pendingUserInputStepper", () => {
  describe("step helpers & navigation", () => {
    it("clamps step indices safely for empty and multi-question decks", () => {
      expect(clampPendingUserInputStepIndex(0, 0)).toBe(0);
      expect(clampPendingUserInputStepIndex(-2, 3)).toBe(0);
      expect(clampPendingUserInputStepIndex(1, 3)).toBe(1);
      expect(clampPendingUserInputStepIndex(5, 3)).toBe(2);
    });

    it("finds the next unanswered question forward and wraps around when jumping via step pills", () => {
      const questions = [
        makeQuestion({ id: "q1" }),
        makeQuestion({ id: "q2" }),
        makeQuestion({ id: "q3" }),
      ];

      // Q1 answered, Q3 answered -> jumping to Q3 wraps to Q2 (index 1)
      const drafts = {
        q1: { selectedOptionValues: ["first"] },
        q3: { selectedOptionValues: ["second"] },
      };
      expect(findNextUnansweredQuestionIndex(questions, drafts, 2)).toBe(1);
      expect(findNextUnansweredQuestionIndex(questions, drafts, 0)).toBe(1);
      expect(countAnsweredPendingUserInputQuestions(questions, drafts)).toBe(2);
      expect(areAllPendingUserInputQuestionsAnswered(questions, drafts)).toBe(false);

      // All answered -> returns -1
      const allDrafts = { ...drafts, q2: { selectedOptionValues: ["first"] } };
      expect(findNextUnansweredQuestionIndex(questions, allDrafts, 0)).toBe(-1);
      expect(areAllPendingUserInputQuestionsAnswered(questions, allDrafts)).toBe(true);
    });
  });

  describe("getRecommendedOptionValue", () => {
    it("prefers explicit recommended flag over label suffix and fallback", () => {
      const question = {
        ...makeQuestion({ id: "q1" }),
        options: [
          { label: "Alpha (Recommended)", description: "First", value: "alpha" },
          { label: "Beta", description: "Second", value: "beta", recommended: true },
        ],
      } as ThreadUserInputQuestion;

      expect(getRecommendedOptionValue(question)).toBe("beta");
    });

    it("detects (Recommended) suffix and grill recommendation marker", () => {
      const suffixQuestion = makeQuestion({ id: "q1" });
      expect(getRecommendedOptionValue(suffixQuestion)).toBe("second");

      const grillQuestion = makeQuestion({
        id: "q2",
        question:
          "Which format? - A) Short: Quick summary. - B) Detailed: Full spec. ➡️ Recommended: B - covers edge cases.",
        options: [
          { label: "A) Short", description: "", value: "short" },
          { label: "B) Detailed", description: "", value: "detailed" },
        ],
      });
      expect(getRecommendedOptionValue(grillQuestion)).toBe("detailed");
    });

    it("falls back to option index 0 when no option is marked recommended", () => {
      const question = makeQuestion({
        id: "q1",
        options: [
          { label: "Default Choice", description: "First", value: "default" },
          { label: "Alt Choice", description: "Second", value: "alt" },
        ],
      });
      expect(getRecommendedOptionValue(question)).toBe("default");
    });

    it("returns null for free-text-only questions with no options", () => {
      const freeText = makeQuestion({ id: "q1", options: [] });
      expect(getRecommendedOptionValue(freeText)).toBeNull();
    });
  });

  describe("resolveOptionSelectionTransition - 1-tap auto-advance, auto-submit, and pause guard", () => {
    it("auto-advances on single-select when more unanswered questions remain", () => {
      const questions = [makeQuestion({ id: "q1" }), makeQuestion({ id: "q2" })];
      const transition = resolveOptionSelectionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition.kind).toBe("advance");
      expect(transition.nextIndex).toBe(1);
      expect(transition.nextDrafts.q1?.selectedOptionValues).toEqual(["first"]);
    });

    it("auto-submits on a 1-question single-select card when no pause guard is active", () => {
      const questions = [makeQuestion({ id: "q1" })];
      const transition = resolveOptionSelectionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        optionValue: "second",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition.kind).toBe("auto-submit");
      expect(transition.answers).toEqual({ q1: "second" });
    });

    it("auto-submits on the final unanswered single-select question of a multi-question card", () => {
      const questions = [makeQuestion({ id: "q1" }), makeQuestion({ id: "q2" })];
      const transition = resolveOptionSelectionTransition({
        questions,
        drafts: { q1: { selectedOptionValues: ["first"] } },
        activeIndex: 1,
        optionValue: "second",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition.kind).toBe("auto-submit");
      expect(transition.answers).toEqual({ q1: "first", q2: "second" });
    });

    it("pauses auto-submit when Type your own is open on the current question", () => {
      const questions = [makeQuestion({ id: "q1" })];
      const transition = resolveOptionSelectionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: true,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition.kind).toBe("stay");
      expect(transition.answers).toEqual({ q1: "first" });
    });

    it("pauses auto-submit when + Add context is expanded or has non-empty text", () => {
      const questions = [makeQuestion({ id: "q1" })];
      const expandedTransition = resolveOptionSelectionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: false,
        contextExpanded: true,
        additionalContext: "",
        canAutoSubmit: true,
      });
      expect(expandedTransition.kind).toBe("stay");
      expect(expandedTransition.answers).toEqual({ q1: "first" });

      const filledCollapsedTransition = resolveOptionSelectionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "Keep the tone casual",
        canAutoSubmit: true,
      });
      expect(filledCollapsedTransition.kind).toBe("stay");
      expect(filledCollapsedTransition.answers).toEqual({ q1: "first" });
    });

    it("still auto-advances earlier questions when + Add context is open, pausing only on the last question", () => {
      const questions = [makeQuestion({ id: "q1" }), makeQuestion({ id: "q2" })];
      const firstTap = resolveOptionSelectionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: false,
        contextExpanded: true,
        additionalContext: "Use bullet points",
        canAutoSubmit: true,
      });
      expect(firstTap.kind).toBe("advance");
      expect(firstTap.nextIndex).toBe(1);

      const secondTap = resolveOptionSelectionTransition({
        questions,
        drafts: firstTap.nextDrafts,
        activeIndex: 1,
        optionValue: "second",
        customInputOpen: false,
        contextExpanded: true,
        additionalContext: "Use bullet points",
        canAutoSubmit: true,
      });
      expect(secondTap.kind).toBe("stay");
      expect(secondTap.answers).toEqual({ q1: "first", q2: "second" });
    });

    it("pauses auto-submit when revisiting and editing an already-answered question after all questions were answered", () => {
      const questions = [makeQuestion({ id: "q1" }), makeQuestion({ id: "q2" })];
      const transition = resolveOptionSelectionTransition({
        questions,
        drafts: {
          q1: { selectedOptionValues: ["first"] },
          q2: { selectedOptionValues: ["second"] },
        },
        activeIndex: 0,
        optionValue: "second",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition.kind).toBe("stay");
      expect(transition.nextIndex).toBe(0);
      expect(transition.answers).toEqual({ q1: "second", q2: "second" });
    });

    it("keeps multi-select questions on the active step so users can toggle multiple choices", () => {
      const questions = [makeQuestion({ id: "q1", multiSelect: true })];
      const first = resolveOptionSelectionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });
      expect(first.kind).toBe("stay");
      expect(first.answers).toEqual({ q1: ["first"] });

      const second = resolveOptionSelectionTransition({
        questions,
        drafts: first.nextDrafts,
        activeIndex: 0,
        optionValue: "second",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });
      expect(second.kind).toBe("stay");
      expect(second.answers).toEqual({ q1: ["first", "second"] });

      const untoggled = resolveOptionSelectionTransition({
        questions,
        drafts: second.nextDrafts,
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });
      expect(untoggled.answers).toEqual({ q1: ["second"] });
    });

    it("blocks auto-submit when thread cannot operate or attachments are blocked", () => {
      expect(
        shouldPauseAutoSubmit({
          isMultiSelect: false,
          customInputOpen: false,
          contextExpanded: false,
          additionalContext: "",
          allAnsweredBeforeAction: false,
          canAutoSubmit: false,
          hasCompleteAnswers: true,
        }),
      ).toBe(true);

      const questions = [makeQuestion({ id: "q1" })];
      const blocked = resolveOptionSelectionTransition({
        questions,
        drafts: { q1: { attachmentCount: 1, attachmentsBlocked: true } },
        activeIndex: 0,
        optionValue: "first",
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });
      expect(blocked.kind).toBe("stay");
      expect(blocked.answers).toBeNull();
    });
  });

  describe("resolveSkipQuestionTransition - per-question Skip", () => {
    it("skips only the active question with its recommended option and advances one step", () => {
      const questions = [
        makeQuestion({ id: "q1" }),
        makeQuestion({
          id: "q2",
          options: [
            { label: "Fallback", description: "First", value: "fallback" },
            { label: "Other", description: "Second", value: "other" },
          ],
        }),
      ];

      const transition = resolveSkipQuestionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition).not.toBeNull();
      expect(transition?.kind).toBe("advance");
      expect(transition?.nextIndex).toBe(1);
      expect(transition?.nextDrafts.q1?.selectedOptionValues).toEqual(["second"]);
      expect(transition?.nextDrafts.q2).toBeUndefined();
    });

    it("auto-submits when skipping the final unanswered question without pause guard", () => {
      const questions = [
        makeQuestion({ id: "q1" }),
        makeQuestion({
          id: "q2",
          options: [
            { label: "Fallback", description: "First", value: "fallback" },
            { label: "Other", description: "Second", value: "other" },
          ],
        }),
      ];

      const transition = resolveSkipQuestionTransition({
        questions,
        drafts: { q1: { selectedOptionValues: ["first"] } },
        activeIndex: 1,
        customInputOpen: false,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition?.kind).toBe("auto-submit");
      expect(transition?.answers).toEqual({ q1: "first", q2: "fallback" });
    });

    it("respects the pause guard when skipping the last question with context open", () => {
      const questions = [makeQuestion({ id: "q1" })];
      const transition = resolveSkipQuestionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        customInputOpen: false,
        contextExpanded: true,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition?.kind).toBe("stay");
      expect(transition?.answers).toEqual({ q1: "second" });
    });

    it("returns null when the active question has no options", () => {
      const questions = [makeQuestion({ id: "q1", options: [] })];
      const transition = resolveSkipQuestionTransition({
        questions,
        drafts: {},
        activeIndex: 0,
        customInputOpen: true,
        contextExpanded: false,
        additionalContext: "",
        canAutoSubmit: true,
      });

      expect(transition).toBeNull();
    });
  });

  describe("resolveUseRecommendedAnswers - bulk shortcut", () => {
    it("fills all remaining unanswered questions while preserving already-answered questions", () => {
      const questions = [
        makeQuestion({ id: "q1" }),
        makeQuestion({ id: "q2" }),
        makeQuestion({
          id: "q3",
          options: [
            { label: "Default", description: "Option 0", value: "default" },
            { label: "Alternate", description: "Option 1", value: "alt" },
          ],
        }),
      ];

      const result = resolveUseRecommendedAnswers(questions, {
        q1: { customAnswer: "My custom choice" },
      });

      expect(result).not.toBeNull();
      expect(result?.filledQuestionIds).toEqual(["q2", "q3"]);
      expect(result?.answers).toEqual({
        q1: "My custom choice",
        q2: "second",
        q3: "default",
      });
    });

    it("returns null when all questions are already answered or an unanswered question has no options", () => {
      const questions = [makeQuestion({ id: "q1" })];
      expect(
        resolveUseRecommendedAnswers(questions, {
          q1: { selectedOptionValues: ["first"] },
        }),
      ).toBeNull();

      const mixed = [makeQuestion({ id: "q1" }), makeQuestion({ id: "q2", options: [] })];
      expect(resolveUseRecommendedAnswers(mixed, {})).toBeNull();

      // Once the free-text question IS answered, Use recommended can fill the remaining option question.
      const resolved = resolveUseRecommendedAnswers(mixed, {
        q2: { customAnswer: "Typed note" },
      });
      expect(resolved?.answers).toEqual({ q1: "second", q2: "Typed note" });
    });
  });

  describe("additionalContext payload trimming & omission", () => {
    it("trims non-empty context and omits blank or whitespace-only context", () => {
      expect(normalizePendingUserInputAdditionalContext(undefined)).toBeUndefined();
      expect(normalizePendingUserInputAdditionalContext("")).toBeUndefined();
      expect(normalizePendingUserInputAdditionalContext("   \n\t  ")).toBeUndefined();
      expect(normalizePendingUserInputAdditionalContext("  Keep it short  ")).toBe("Keep it short");

      const withoutContext = buildPendingUserInputSubmitPayload({ q1: "first" }, "   ");
      expect(withoutContext).toEqual({ answers: { q1: "first" } });
      expect("additionalContext" in (withoutContext ?? {})).toBe(false);

      const withContext = buildPendingUserInputSubmitPayload(
        { q1: "first" },
        "  Prefer simple words  ",
      );
      expect(withContext).toEqual({
        answers: { q1: "first" },
        additionalContext: "Prefer simple words",
      });

      expect(buildPendingUserInputSubmitPayload(null, "note")).toBeNull();
    });
  });

  describe("isCustomAnswerInputVisible", () => {
    it("respects allowCustomAnswer, free-text questions, explicit open state, and existing drafts", () => {
      const standard = makeQuestion({ id: "q1" });
      expect(
        isCustomAnswerInputVisible({ question: standard, draft: undefined, explicitlyOpen: false }),
      ).toBe(false);
      expect(
        isCustomAnswerInputVisible({ question: standard, draft: undefined, explicitlyOpen: true }),
      ).toBe(true);
      expect(
        isCustomAnswerInputVisible({
          question: standard,
          draft: { customAnswer: "Custom" },
          explicitlyOpen: false,
        }),
      ).toBe(true);
      expect(
        isCustomAnswerInputVisible({
          question: standard,
          draft: { attachmentCount: 1 },
          explicitlyOpen: false,
        }),
      ).toBe(true);

      const disallowed = makeQuestion({ id: "q2", allowCustomAnswer: false });
      expect(
        isCustomAnswerInputVisible({
          question: disallowed,
          draft: undefined,
          explicitlyOpen: true,
        }),
      ).toBe(false);

      const freeText = makeQuestion({ id: "q3", options: [] });
      expect(
        isCustomAnswerInputVisible({ question: freeText, draft: undefined, explicitlyOpen: false }),
      ).toBe(true);

      const prefilled = makeQuestion({ id: "q4", initialAnswer: "Prefilled" });
      expect(
        isCustomAnswerInputVisible({
          question: prefilled,
          draft: undefined,
          explicitlyOpen: false,
        }),
      ).toBe(true);
    });
  });

  describe("derivePendingUserInputPrimaryAction", () => {
    it("hides primary button in 1-tap single-select mode and shows Next/Submit when explicit action is needed", () => {
      const single = makeQuestion({ id: "q1" });
      const multi = makeQuestion({ id: "q1", multiSelect: true });

      expect(
        derivePendingUserInputPrimaryAction({
          activeQuestion: single,
          questionCount: 2,
          activeQuestionAnswered: false,
          nextUnansweredIndex: 1,
          customInputVisible: false,
          hasCompleteAnswers: false,
          canOperateThread: true,
          responseDisabled: false,
          isAutoSubmitting: false,
        }),
      ).toBeNull();

      expect(
        derivePendingUserInputPrimaryAction({
          activeQuestion: multi,
          questionCount: 2,
          activeQuestionAnswered: true,
          nextUnansweredIndex: 1,
          customInputVisible: false,
          hasCompleteAnswers: false,
          canOperateThread: true,
          responseDisabled: false,
          isAutoSubmitting: false,
        }),
      ).toEqual({ kind: "next", label: "Next", enabled: true });

      expect(
        derivePendingUserInputPrimaryAction({
          activeQuestion: single,
          questionCount: 2,
          activeQuestionAnswered: true,
          nextUnansweredIndex: -1,
          customInputVisible: false,
          hasCompleteAnswers: true,
          canOperateThread: true,
          responseDisabled: false,
          isAutoSubmitting: false,
        }),
      ).toEqual({ kind: "submit", label: "Submit answers", enabled: true });

      expect(
        derivePendingUserInputPrimaryAction({
          activeQuestion: single,
          questionCount: 1,
          activeQuestionAnswered: true,
          nextUnansweredIndex: -1,
          customInputVisible: false,
          hasCompleteAnswers: true,
          canOperateThread: false,
          responseDisabled: false,
          isAutoSubmitting: false,
        }),
      ).toEqual({ kind: "submit", label: "Submit answers", enabled: false });
    });
  });
});
