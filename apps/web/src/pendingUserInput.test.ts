import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import { formatInlineContextReference } from "./lib/composerContextReferences";
import { threadContextRecord, threadContextReference } from "./lib/composerContextRecords";

import {
  SKIPPED_ANSWER,
  applyRecommendedToUnansweredPendingUserInputDrafts,
  buildSkippedPendingUserInputDraftAnswer,
  countPendingUserInputAnswerBreakdown,
  isPendingUserInputDraftSkipped,
  resolveExplicitRecommendedPendingUserInputOptionValue,
  buildPendingUserInputAnswers,
  buildRecommendedPendingUserInputAnswers,
  buildSkippedPendingUserInputAnswers,
  countAnsweredPendingUserInputQuestions,
  derivePendingUserInputProgress,
  findFirstUnansweredPendingUserInputQuestionIndex,
  findNextUnansweredPendingUserInputQuestionIndex,
  projectPendingUserInputAnswer,
  resolvePendingUserInputAnswer,
  resolveRecommendedPendingUserInputOptionValue,
  setPendingUserInputCustomAnswer,
  buildPendingUserInputContext,
  collectPendingUserInputTypedText,
  threadContextsReferencedByAnswer,
  togglePendingUserInputOptionSelection,
} from "./pendingUserInput";

describe("projectPendingUserInputAnswer", () => {
  const record = threadContextRecord(
    {
      environmentId: EnvironmentId.make("env-answer"),
      threadId: ThreadId.make("reference-thread"),
    },
    "Reference work",
  );

  it("sends thread chips as readable links with the actual thread ID", () => {
    const answer = `Compare ${formatInlineContextReference(threadContextReference(record))}`;
    expect(projectPendingUserInputAnswer(answer, [record])).toBe(
      "Compare [Reference work](t3-thread://v1/reference-thread)",
    );
  });

  it("leaves plain answers unchanged when the draft has unreferenced thread records", () => {
    expect(projectPendingUserInputAnswer("Plain answer", [record])).toBe("Plain answer");
  });

  it("preserves option values and exact answer text", () => {
    const options = [" first\t", "second"];
    expect(projectPendingUserInputAnswer(options, [record])).toBe(options);
    expect(projectPendingUserInputAnswer("  Edited answer\n", [record])).toBe("  Edited answer\n");
  });
});

describe("threadContextsReferencedByAnswer", () => {
  const kept = threadContextRecord(
    { environmentId: EnvironmentId.make("env-answer"), threadId: ThreadId.make("kept-thread") },
    "Kept work",
  );
  const deleted = threadContextRecord(
    { environmentId: EnvironmentId.make("env-answer"), threadId: ThreadId.make("deleted-thread") },
    "Deleted work",
  );

  it("preserves remaining chips without restoring deleted thread records", () => {
    const answer = `Compare ${formatInlineContextReference(threadContextReference(kept))}`;
    expect(threadContextsReferencedByAnswer(answer, [deleted, kept])).toEqual([kept]);
  });
});

const singleSelectQuestion = {
  id: "scope",
  header: "Scope",
  question: "What should the plan target first?",
  options: [
    {
      label: "Orchestration-first",
      description: "Focus on orchestration first",
    },
  ],
  multiSelect: false,
} as const;

const multiSelectQuestion = {
  id: "areas",
  header: "Areas",
  question: "Which areas should this change cover?",
  options: [
    {
      label: "Server",
      description: "Server",
    },
    {
      label: "Web",
      description: "Web",
    },
  ],
  multiSelect: true,
} as const;

const nativeChoiceQuestion = {
  id: "result",
  header: "Result",
  question: "Which result should be used?",
  options: [
    { value: " first\t", label: "Result", description: "First result" },
    { value: "second", label: "Result", description: "Second result" },
  ],
  allowCustomAnswer: false,
  multiSelect: false,
} as const;

describe("resolvePendingUserInputAnswer", () => {
  it("preserves exact editor text, including a deliberately cleared answer", () => {
    const question = { ...singleSelectQuestion, initialAnswer: "  Proposed message\n" };
    expect(resolvePendingUserInputAnswer(question, { customAnswer: question.initialAnswer })).toBe(
      question.initialAnswer,
    );
    expect(resolvePendingUserInputAnswer(question, { customAnswer: "  Edited message\n\n" })).toBe(
      "  Edited message\n\n",
    );
    expect(resolvePendingUserInputAnswer(question, { customAnswer: "" })).toBe("");
    expect(resolvePendingUserInputAnswer(question, { customAnswer: " \n" })).toBe(" \n");
    expect(
      setPendingUserInputCustomAnswer(
        { selectedOptionValues: ["Orchestration-first"] },
        "",
        question,
      ),
    ).toEqual({ customAnswer: "" });
    const questions = [question, { ...singleSelectQuestion, id: "follow-up" }];
    const drafts = { scope: { customAnswer: "" } };
    expect(findFirstUnansweredPendingUserInputQuestionIndex(questions, drafts)).toBe(1);
    expect(derivePendingUserInputProgress([question], drafts, 0)).toMatchObject({
      customAnswer: "",
      resolvedAnswer: "",
      canAdvance: true,
      isComplete: true,
    });
  });

  it("sends picked options exactly and keeps the typed text as context", () => {
    expect(
      resolvePendingUserInputAnswer(singleSelectQuestion, {
        selectedOptionValues: ["Orchestration-first"],
        customAnswer: "  Keep the existing envelope for one release ",
      }),
    ).toBe("Orchestration-first");
    expect(
      resolvePendingUserInputAnswer(multiSelectQuestion, {
        selectedOptionValues: ["Server", "Web"],
        customAnswer: "skip mobile",
      }),
    ).toEqual(["Server", "Web"]);
  });

  it("sends typed text alone when no option is selected", () => {
    expect(
      resolvePendingUserInputAnswer(singleSelectQuestion, { customAnswer: "Something else" }),
    ).toBe("Something else");
  });

  it("falls back to the selected option for single-select questions", () => {
    expect(
      resolvePendingUserInputAnswer(singleSelectQuestion, {
        selectedOptionValues: ["Orchestration-first"],
      }),
    ).toBe("Orchestration-first");
  });

  it("returns all selected labels for multi-select questions", () => {
    expect(
      resolvePendingUserInputAnswer(multiSelectQuestion, {
        selectedOptionValues: ["Server", "Web"],
      }),
    ).toEqual(["Server", "Web"]);
  });

  it("keeps the selected options when a note is typed", () => {
    expect(
      setPendingUserInputCustomAnswer({ selectedOptionValues: ["Server", "Web"] }, "a note"),
    ).toEqual({ customAnswer: "a note", selectedOptionValues: ["Server", "Web"] });
  });

  it("keeps the typed note when an option is selected", () => {
    expect(
      togglePendingUserInputOptionSelection(
        singleSelectQuestion,
        { customAnswer: "a note" },
        "Orchestration-first",
      ),
    ).toEqual({ customAnswer: "a note", selectedOptionValues: ["Orchestration-first"] });
  });

  it("clears a single-select option on a second click and keeps the note", () => {
    expect(
      togglePendingUserInputOptionSelection(
        singleSelectQuestion,
        { customAnswer: "a note", selectedOptionValues: ["Orchestration-first"] },
        "Orchestration-first",
      ),
    ).toEqual({ customAnswer: "a note" });
  });

  it("does not replace a required choice with a custom answer", () => {
    expect(
      resolvePendingUserInputAnswer(nativeChoiceQuestion, {
        selectedOptionValues: ["second"],
        customAnswer: "Use another result",
      }),
    ).toBe("second");
  });

  it("does not submit labels or unknown values when an option has a value", () => {
    expect(
      resolvePendingUserInputAnswer(nativeChoiceQuestion, {
        selectedOptionValues: ["Result", "unknown"],
      }),
    ).toBeNull();
  });
});

describe("togglePendingUserInputOptionSelection", () => {
  it("toggles options for multi-select questions", () => {
    expect(togglePendingUserInputOptionSelection(multiSelectQuestion, undefined, "Server")).toEqual(
      {
        customAnswer: "",
        selectedOptionValues: ["Server"],
      },
    );

    expect(
      togglePendingUserInputOptionSelection(
        multiSelectQuestion,
        {
          selectedOptionValues: ["Server", "Web"],
        },
        "Server",
      ),
    ).toEqual({
      customAnswer: "",
      selectedOptionValues: ["Web"],
    });
  });

  it("selects and removes options with the same label independently", () => {
    const question = { ...nativeChoiceQuestion, multiSelect: true };
    const firstSelected = togglePendingUserInputOptionSelection(question, undefined, " first\t");
    const bothSelected = togglePendingUserInputOptionSelection(question, firstSelected, "second");

    expect(buildPendingUserInputAnswers([question], { result: bothSelected })).toEqual({
      result: [" first\t", "second"],
    });

    const secondSelected = togglePendingUserInputOptionSelection(
      question,
      bothSelected,
      " first\t",
    );
    expect(buildPendingUserInputAnswers([question], { result: secondSelected })).toEqual({
      result: ["second"],
    });
  });
});

describe("buildPendingUserInputAnswers", () => {
  it("returns a canonical answer map for complete prompts", () => {
    expect(
      buildPendingUserInputAnswers(
        [
          singleSelectQuestion,
          {
            id: "compat",
            header: "Compat",
            question: "How strict should compatibility be?",
            options: [
              {
                label: "Keep current envelope",
                description: "Preserve current wire format",
              },
            ],
            multiSelect: false,
          },
        ],
        {
          scope: {
            selectedOptionValues: ["Orchestration-first"],
          },
          compat: {
            customAnswer: "Keep the current envelope for one release window",
          },
        },
      ),
    ).toEqual({
      scope: "Orchestration-first",
      compat: "Keep the current envelope for one release window",
    });
  });

  it("returns arrays for answered multi-select prompts", () => {
    expect(
      buildPendingUserInputAnswers([multiSelectQuestion], {
        areas: {
          selectedOptionValues: ["Server", "Web"],
        },
      }),
    ).toEqual({
      areas: ["Server", "Web"],
    });
  });

  it("returns null when any question is unanswered", () => {
    expect(buildPendingUserInputAnswers([singleSelectQuestion], {})).toBeNull();
  });

  it.each([" first\t", ""])("preserves the exact selected option value %j", (value) => {
    const question = {
      ...nativeChoiceQuestion,
      options: [{ ...nativeChoiceQuestion.options[0], value }, nativeChoiceQuestion.options[1]],
    };
    const draft = togglePendingUserInputOptionSelection(question, undefined, value);

    expect(buildPendingUserInputAnswers([question], { result: draft })).toEqual({ result: value });
    expect(derivePendingUserInputProgress([question], { result: draft }, 0)).toMatchObject({
      selectedOptionValues: [value],
      answeredQuestionCount: 1,
      canAdvance: true,
      isComplete: true,
    });
  });
});

describe("pending user input question progress", () => {
  const questions = [
    singleSelectQuestion,
    {
      id: "compat",
      header: "Compat",
      question: "How strict should compatibility be?",
      options: [
        {
          label: "Keep current envelope",
          description: "Preserve current wire format",
        },
      ],
      multiSelect: false,
    },
  ] as const;

  it("counts only answered questions", () => {
    expect(
      countAnsweredPendingUserInputQuestions(questions, {
        scope: {
          selectedOptionValues: ["Orchestration-first"],
        },
      }),
    ).toBe(1);
  });

  it("finds the first unanswered question", () => {
    expect(
      findFirstUnansweredPendingUserInputQuestionIndex(questions, {
        scope: {
          selectedOptionValues: ["Orchestration-first"],
        },
      }),
    ).toBe(1);
  });

  it("returns the last question index when all answers are complete", () => {
    expect(
      findFirstUnansweredPendingUserInputQuestionIndex(questions, {
        scope: {
          selectedOptionValues: ["Orchestration-first"],
        },
        compat: {
          customAnswer: "Keep it for one release window",
        },
      }),
    ).toBe(1);
  });

  it("derives the active question and advancement state", () => {
    expect(
      derivePendingUserInputProgress(
        questions,
        {
          scope: {
            selectedOptionValues: ["Orchestration-first"],
          },
        },
        0,
      ),
    ).toMatchObject({
      questionIndex: 0,
      activeQuestion: questions[0],
      selectedOptionValues: ["Orchestration-first"],
      customAnswer: "",
      resolvedAnswer: "Orchestration-first",
      answeredQuestionCount: 1,
      isLastQuestion: false,
      isComplete: false,
      canAdvance: true,
    });
  });

  it("treats multi-select questions as answered when they have selected options", () => {
    expect(
      derivePendingUserInputProgress(
        [multiSelectQuestion],
        {
          areas: {
            selectedOptionValues: ["Server", "Web"],
          },
        },
        0,
      ),
    ).toMatchObject({
      selectedOptionValues: ["Server", "Web"],
      resolvedAnswer: ["Server", "Web"],
      canAdvance: true,
      isComplete: true,
    });
  });

  it("requires an option when custom answers are disabled", () => {
    const drafts = { result: { customAnswer: "Use another result" } };

    expect(buildPendingUserInputAnswers([nativeChoiceQuestion], drafts)).toBeNull();
    expect(derivePendingUserInputProgress([nativeChoiceQuestion], drafts, 0)).toMatchObject({
      customAnswer: "",
      usingCustomAnswer: false,
      resolvedAnswer: null,
      answeredQuestionCount: 0,
      canAdvance: false,
      isComplete: false,
    });
  });
});

it("accepts attachment-only answers after every upload finishes", () => {
  const questions = [
    { id: "spec", header: "Spec", question: "Provide a spec", options: [], multiSelect: false },
  ];
  expect(buildPendingUserInputAnswers(questions, { spec: { attachmentCount: 1 } })).toEqual({
    spec: "",
  });
  expect(
    buildPendingUserInputAnswers(questions, {
      spec: { attachmentCount: 1, attachmentsBlocked: true },
    }),
  ).toBeNull();
  expect(
    buildPendingUserInputAnswers([{ ...questions[0]!, allowCustomAnswer: false }], {
      spec: { attachmentCount: 1 },
    }),
  ).toBeNull();
});

describe("buildSkippedPendingUserInputAnswers", () => {
  it("answers every question with the skip notice", () => {
    const answers = buildSkippedPendingUserInputAnswers([
      singleSelectQuestion,
      multiSelectQuestion,
    ]);
    expect(Object.keys(answers)).toEqual(["scope", "areas"]);
    expect(answers.scope).toMatch(/^Skipped/);
    expect(answers.areas).toBe(answers.scope);
  });
});

describe("stepper helpers", () => {
  it("identifies the recommended option via label suffix, grill marker, or option 0 fallback", () => {
    expect(
      resolveRecommendedPendingUserInputOptionValue({
        id: "q-suffix",
        header: "Approach",
        question: "Pick one",
        options: [
          { label: "Fast", description: "Quick" },
          { label: "Safe (Recommended)", description: "Safer", value: "safe-id" },
        ],
        multiSelect: false,
      }),
    ).toBe("safe-id");

    expect(
      resolveRecommendedPendingUserInputOptionValue({
        id: "q-fallback",
        header: "Scope",
        question: "Pick one",
        options: [
          { label: "First", description: "Default" },
          { label: "Second", description: "Alt" },
        ],
        multiSelect: false,
      }),
    ).toBe("First");

    expect(
      resolveRecommendedPendingUserInputOptionValue({
        id: "q-empty",
        header: "Note",
        question: "Write anything",
        options: [],
        multiSelect: false,
      }),
    ).toBeNull();
  });

  it("fills only remaining unanswered questions with recommended options", () => {
    const questions = [
      {
        id: "q1",
        header: "One",
        question: "First?",
        options: [
          { label: "Alpha", description: "A" },
          { label: "Beta (Recommended)", description: "B" },
        ],
        multiSelect: false,
      },
      {
        id: "q2",
        header: "Two",
        question: "Second?",
        options: [
          { label: "Fast", description: "F" },
          { label: "Thorough (Recommended)", description: "T", value: "thorough" },
        ],
        multiSelect: false,
      },
    ] as const;

    const drafts = applyRecommendedToUnansweredPendingUserInputDrafts(questions, {
      q1: { selectedOptionValues: ["Alpha"] },
    });
    expect(drafts.q1?.selectedOptionValues).toEqual(["Alpha"]);
    expect(drafts.q2?.selectedOptionValues).toEqual(["thorough"]);
    expect(
      buildRecommendedPendingUserInputAnswers(questions, {
        q1: { selectedOptionValues: ["Alpha"] },
      }),
    ).toEqual({
      q1: "Alpha",
      q2: "thorough",
    });
  });

  it("finds the next unanswered question wrapping around and returns null when complete", () => {
    const questions = [
      { ...singleSelectQuestion, id: "q0" },
      { ...singleSelectQuestion, id: "q1" },
      { ...singleSelectQuestion, id: "q2" },
    ];
    expect(
      findNextUnansweredPendingUserInputQuestionIndex(
        questions,
        { q0: { selectedOptionValues: ["Orchestration-first"] } },
        0,
      ),
    ).toBe(1);
    expect(
      findNextUnansweredPendingUserInputQuestionIndex(
        questions,
        {
          q1: { selectedOptionValues: ["Orchestration-first"] },
          q2: { selectedOptionValues: ["Orchestration-first"] },
        },
        2,
      ),
    ).toBe(0);
    expect(
      findNextUnansweredPendingUserInputQuestionIndex(
        questions,
        {
          q0: { selectedOptionValues: ["Orchestration-first"] },
          q1: { selectedOptionValues: ["Orchestration-first"] },
          q2: { selectedOptionValues: ["Orchestration-first"] },
        },
        2,
      ),
    ).toBeNull();
  });
});

describe("typed text on a question card", () => {
  const scope = { ...singleSelectQuestion, id: "q1", header: "Scope" };
  const area = { ...singleSelectQuestion, id: "q2", header: "Area" };

  it("sends text beside a pick as context, and text alone as the answer", () => {
    const drafts = {
      q1: { selectedOptionValues: ["Orchestration-first"], customAnswer: " keep the envelope " },
      q2: { customAnswer: "Something else" },
    };
    expect(buildPendingUserInputAnswers([scope, area], drafts)).toEqual({
      q1: "Orchestration-first",
      q2: "Something else",
    });
    expect(buildPendingUserInputContext([scope, area], drafts)).toBe("Scope: keep the envelope");
    expect(buildPendingUserInputContext([scope], drafts)).toBe("keep the envelope");
  });

  it("treats text as context when the question takes no custom answer", () => {
    const question = { ...scope, allowCustomAnswer: false };
    const drafts = { q1: { customAnswer: "note" } };
    expect(buildPendingUserInputAnswers([question], drafts)).toBeNull();
    expect(buildPendingUserInputContext([question], drafts)).toBe("note");
  });

  it("collects all typed text, but not an untouched prefilled answer", () => {
    expect(
      collectPendingUserInputTypedText([scope, area], {
        q1: { selectedOptionValues: ["Orchestration-first"], customAnswer: "one" },
        q2: { customAnswer: "two" },
      }),
    ).toBe("Scope: one\nArea: two");
    expect(
      collectPendingUserInputTypedText([{ ...scope, initialAnswer: "Draft" }], {
        q1: { customAnswer: "Draft" },
      }),
    ).toBe("");
    expect(collectPendingUserInputTypedText([scope], {})).toBe("");
  });
});

describe("honest skip and explicit recommended helpers", () => {
  it("resolves skipped drafts to SKIPPED_ANSWER even when allowCustomAnswer is false", () => {
    const skippedDraft = buildSkippedPendingUserInputDraftAnswer();
    expect(isPendingUserInputDraftSkipped(skippedDraft)).toBe(true);
    expect(isPendingUserInputDraftSkipped({ selectedOptionValues: ["A"] })).toBe(false);
    expect(
      buildPendingUserInputAnswers([nativeChoiceQuestion], {
        result: skippedDraft,
      }),
    ).toEqual({
      result: SKIPPED_ANSWER,
    });
  });

  it("separates answered, skipped, and unanswered counts in breakdown", () => {
    const questions = [
      { ...singleSelectQuestion, id: "q1" },
      { ...singleSelectQuestion, id: "q2" },
      { ...singleSelectQuestion, id: "q3" },
    ];
    expect(
      countPendingUserInputAnswerBreakdown(questions, {
        q1: { selectedOptionValues: ["Orchestration-first"] },
        q2: buildSkippedPendingUserInputDraftAnswer(),
      }),
    ).toEqual({
      answered: 1,
      skipped: 1,
      unanswered: 1,
      firstUnansweredIndex: 2,
    });
  });

  it("returns null from resolveExplicitRecommendedPendingUserInputOptionValue when no option is explicitly marked", () => {
    expect(
      resolveExplicitRecommendedPendingUserInputOptionValue({
        id: "q-plain",
        header: "Plain",
        question: "Pick one",
        options: [
          { label: "First", description: "One" },
          { label: "Second", description: "Two" },
        ],
        multiSelect: false,
      }),
    ).toBeNull();

    expect(
      resolveExplicitRecommendedPendingUserInputOptionValue({
        id: "q-explicit",
        header: "Explicit",
        question: "Pick one",
        options: [
          { label: "First", description: "One" },
          { label: "Second (Recommended)", description: "Two", value: "two" },
        ],
        multiSelect: false,
      }),
    ).toBe("two");
  });
});
