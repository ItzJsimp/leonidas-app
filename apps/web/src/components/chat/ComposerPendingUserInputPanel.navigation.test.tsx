import { RuntimeRequestId } from "@t3tools/contracts";
import { act, useState, type ReactNode } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  setPendingUserInputInlineCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";

vi.mock("../ui/collapsible", () => {
  const Children = ({ children }: { children: ReactNode }) => <>{children}</>;
  return {
    Collapsible: Children,
    CollapsiblePanel: Children,
    CollapsibleTrigger: Children,
  };
});

import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";

const prompt: PendingUserInput = {
  requestId: RuntimeRequestId.make("question-navigation"),
  createdAt: "2026-10-09T00:00:00.000Z",
  dismissible: false,
  responseCapability: "live" as const,
  questions: [0, 1, 2].map((index) => ({
    id: `question-${index}`,
    header: `Question ${index + 1}`,
    question: `Choose for question ${index + 1}`,
    options: [
      { label: "Incremental", description: "One module at a time" },
      { label: "Rewrite (Recommended)", description: "Start from scratch" },
    ],
    allowCustomAnswer: true,
    multiSelect: false,
  })),
};

const EMPTY_ANSWERS: Record<string, PendingUserInputDraftAnswer> = {};
const NOOP_SUBMIT = () => {};

function Questions({
  activePrompt = prompt,
  initialIndex = 0,
  initialAnswers = EMPTY_ANSWERS,
  initialContext = "",
  onSubmit = NOOP_SUBMIT,
}: {
  activePrompt?: PendingUserInput;
  initialIndex?: number;
  initialAnswers?: Record<string, PendingUserInputDraftAnswer>;
  initialContext?: string;
  onSubmit?: (answers?: Record<string, string | string[]>, context?: string) => void;
}) {
  const [questionIndex, setQuestionIndex] = useState(initialIndex);
  const [answers, setAnswers] =
    useState<Record<string, PendingUserInputDraftAnswer>>(initialAnswers);
  const [additionalContext, setAdditionalContext] = useState(initialContext);
  const advance = () =>
    setQuestionIndex((current) => Math.min(current + 1, activePrompt.questions.length - 1));
  return (
    <>
      <output data-testid="active-index">{questionIndex}</output>
      <output data-testid="additional-context">{additionalContext}</output>
      <button onClick={advance}>ExternalNext</button>
      <button onClick={() => setQuestionIndex((current) => Math.max(current - 1, 0))}>
        ExternalPrevious
      </button>
      <ComposerPendingUserInputPanel
        pendingUserInputs={[activePrompt]}
        disabled={false}
        respondingRequestIds={[]}
        answers={answers}
        additionalContext={additionalContext}
        questionIndex={questionIndex}
        onSelectQuestionIndex={setQuestionIndex}
        onAdvance={advance}
        onSubmit={(submittedAnswers) => onSubmit(submittedAnswers, additionalContext)}
        onChangeCustomAnswer={(questionId, value) => {
          const question = activePrompt.questions.find((entry) => entry.id === questionId)!;
          setAnswers((existing) => ({
            ...existing,
            [questionId]: setPendingUserInputInlineCustomAnswer(
              question,
              existing[questionId],
              value,
            ),
          }));
        }}
        onChangeAdditionalContext={setAdditionalContext}
        onSkipQuestion={(questionId, optionValue) => {
          if (optionValue === null) return;
          setAnswers((existing) => ({
            ...existing,
            [questionId]: { selectedOptionValues: [optionValue] },
          }));
        }}
        onToggleOption={(questionId, value) => {
          const question = activePrompt.questions.find((entry) => entry.id === questionId)!;
          setAnswers((existing) => ({
            ...existing,
            [questionId]: togglePendingUserInputOptionSelection(
              question,
              existing[questionId],
              value,
            ),
          }));
        }}
        onDismiss={() => {}}
      />
    </>
  );
}

let renderer: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
  vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function chooseOption(label = "Incremental") {
  await act(async () => {
    renderer!.root
      .findAllByType("button")
      .find((button) => button.props["data-pending-user-input-option"] === label)!
      .props.onClick();
  });
}

async function clickButtonByAttr(attr: string, value?: string | number) {
  await act(async () => {
    renderer!.root
      .findAllByType("button")
      .find((button) =>
        value === undefined ? button.props[attr] !== undefined : button.props[attr] === value,
      )!
      .props.onClick();
  });
}

async function navigate(label: string) {
  await act(async () => {
    renderer!.root
      .findAllByType("button")
      .find((button) => button.children.includes(label))!
      .props.onClick();
  });
}

function activeIndex() {
  return renderer!.root
    .findAllByType("output")
    .find((node) => node.props["data-testid"] === "active-index")!
    .children.join("");
}

it("does not skip the next unanswered question after manual advance", async () => {
  await act(async () => {
    renderer = create(<Questions />);
  });
  await chooseOption();
  await navigate("ExternalNext");
  expect(activeIndex()).toBe("1");
  await act(async () => vi.advanceTimersByTime(200));
  expect(activeIndex()).toBe("1");

  await chooseOption();
  await act(async () => vi.advanceTimersByTime(200));
  expect(activeIndex()).toBe("2");
});

it("does not undo previous-question navigation with a stale timer", async () => {
  await act(async () => {
    renderer = create(<Questions initialIndex={1} />);
  });
  await chooseOption();
  await navigate("ExternalPrevious");
  await act(async () => vi.advanceTimersByTime(200));
  expect(activeIndex()).toBe("0");
});

it("still auto-advances once after the answer draft rerenders the same question", async () => {
  await act(async () => {
    renderer = create(<Questions />);
  });
  await chooseOption();
  await act(async () => vi.advanceTimersByTime(200));
  expect(activeIndex()).toBe("1");
  await act(async () => vi.advanceTimersByTime(200));
  expect(activeIndex()).toBe("1");
});

it("renders repaired explanations inside clickable choices and submits the exact answer", async () => {
  const onToggleOption = vi.fn();
  const onSubmit = vi.fn();
  await act(async () => {
    renderer = create(
      <ComposerPendingUserInputPanel
        pendingUserInputs={[
          {
            ...prompt,
            questions: [
              {
                id: "repair",
                header: "Approach",
                allowCustomAnswer: false,
                multiSelect: false,
                question:
                  "Choose a path - **A) Native:** Reuse existing tools. - **B) Custom:** Build new tools. ➡️ **Recommended: A** - Smaller change.",
                options: [
                  {
                    label: "Native (Recommended)",
                    description: "Native (Recommended)",
                    value: "native-id",
                  },
                  { label: "Custom", description: "Custom" },
                ],
              },
            ],
          },
        ]}
        respondingRequestIds={[]}
        answers={{}}
        questionIndex={0}
        onToggleOption={onToggleOption}
        onSubmit={onSubmit}
        onAdvance={() => {}}
        onDismiss={() => {}}
      />,
    );
  });
  const choice = renderer!.root
    .findAllByType("button")
    .find((button) =>
      button
        .findAllByType("span")
        .some((span) => span.children.includes("Reuse existing tools. Smaller change.")),
    )!;
  expect(choice).toBeDefined();
  expect(choice.findAllByType("span").some((span) => span.children.includes("A"))).toBe(true);
  expect(choice.findAllByType("span").some((span) => span.children.includes("Recommended"))).toBe(
    true,
  );
  expect(renderer!.root.findAllByType("p")[0]?.children).toEqual(["Choose a path"]);
  await act(async () => choice.props.onClick());
  expect(onToggleOption).toHaveBeenCalledWith("repair", "native-id");
  await act(async () => vi.advanceTimersByTime(149));
  expect(onSubmit).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTime(1));
  expect(onSubmit).toHaveBeenCalledWith({ repair: "native-id" });
});

it("auto-advances across single-select questions and auto-submits after 150ms on the final step", async () => {
  const onSubmit = vi.fn();
  await act(async () => {
    renderer = create(<Questions onSubmit={onSubmit} />);
  });

  await chooseOption("Incremental");
  await act(async () => vi.advanceTimersByTime(150));
  expect(activeIndex()).toBe("1");

  await chooseOption("Rewrite (Recommended)");
  await act(async () => vi.advanceTimersByTime(150));
  expect(activeIndex()).toBe("2");

  await chooseOption("Incremental");
  // Visual confirmation tick is shown during the ~150ms delay before submit fires.
  const selectedChoice = renderer!.root
    .findAllByType("button")
    .find((button) => button.props["data-pending-user-input-option"] === "Incremental")!;
  expect(selectedChoice.props["data-option-selected"]).toBe("true");
  expect(onSubmit).not.toHaveBeenCalled();

  await act(async () => vi.advanceTimersByTime(150));
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith(
    {
      "question-0": "Incremental",
      "question-1": "Rewrite (Recommended)",
      "question-2": "Incremental",
    },
    "",
  );
});

it("supports step tab jumping, answered indicators, and inline Back navigation", async () => {
  await act(async () => {
    renderer = create(<Questions />);
  });

  await clickButtonByAttr("data-pending-user-input-step", 2);
  expect(activeIndex()).toBe("2");

  // Inline Back moves back one step inside the card.
  await clickButtonByAttr("data-pending-user-input-back");
  expect(activeIndex()).toBe("1");

  // Selecting an option on Q2 marks step 1 answered and advances to the next unanswered step (Q3).
  await chooseOption("Incremental");
  await act(async () => vi.advanceTimersByTime(150));
  expect(activeIndex()).toBe("2");

  // Selecting an option on Q3 wraps around to the remaining unanswered step (Q1).
  await chooseOption("Incremental");
  await act(async () => vi.advanceTimersByTime(150));
  expect(activeIndex()).toBe("0");

  const step1 = renderer!.root
    .findAllByType("button")
    .find((button) => button.props["data-pending-user-input-step"] === 1)!;
  expect(step1.props["data-step-answered"]).toBe("true");
});

it("pauses auto-submit when Type your own is open and submits custom text inline on Enter", async () => {
  const onSubmit = vi.fn();
  const singleQuestionPrompt: PendingUserInput = {
    ...prompt,
    questions: [prompt.questions[0]!],
  };
  await act(async () => {
    renderer = create(<Questions activePrompt={singleQuestionPrompt} onSubmit={onSubmit} />);
  });

  await clickButtonByAttr("data-pending-user-input-custom-trigger");
  const customInput = renderer!.root
    .findAllByType("input")
    .find((input) => input.props["data-pending-user-input-custom-input"] !== undefined)!;
  expect(customInput).toBeDefined();

  // Picking a preset while custom input is open must NOT auto-submit.
  await chooseOption("Incremental");
  await act(async () => vi.advanceTimersByTime(300));
  expect(onSubmit).not.toHaveBeenCalled();

  // Typing a custom answer clears the preset and submits explicitly on Enter.
  await act(async () => {
    customInput.props.onChange({ target: { value: "Hybrid migration" } });
  });
  await act(async () => {
    const updatedInput = renderer!.root
      .findAllByType("input")
      .find((input) => input.props["data-pending-user-input-custom-input"] !== undefined)!;
    updatedInput.props.onKeyDown({ key: "Enter", preventDefault: vi.fn() });
  });
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith({ "question-0": "Hybrid migration" }, "");
});

it("pauses auto-submit when Add context is expanded or filled and submits with additionalContext", async () => {
  const onSubmit = vi.fn();
  const singleQuestionPrompt: PendingUserInput = {
    ...prompt,
    questions: [prompt.questions[0]!],
  };
  await act(async () => {
    renderer = create(<Questions activePrompt={singleQuestionPrompt} onSubmit={onSubmit} />);
  });

  // Expand "+ Add context" pill and type a note.
  await clickButtonByAttr("data-pending-user-input-context-toggle");
  const contextInput = renderer!.root
    .findAllByType("input")
    .find((input) => input.props["data-pending-user-input-context-input"] !== undefined)!;
  await act(async () => {
    contextInput.props.onChange({ target: { value: "Preserve existing migrations" } });
  });

  // Collapse the context panel - non-empty text should still pause auto-submit.
  await clickButtonByAttr("data-pending-user-input-context-toggle");
  await chooseOption("Incremental");
  await act(async () => vi.advanceTimersByTime(300));
  expect(onSubmit).not.toHaveBeenCalled();

  // Explicit Submit button sends both the selected answer and additionalContext.
  await clickButtonByAttr("data-pending-user-input-primary-action");
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith(
    { "question-0": "Incremental" },
    "Preserve existing migrations",
  );
});

it("pauses auto-submit when revisiting an already-answered question on a completed card", async () => {
  const onSubmit = vi.fn();
  const twoQuestionPrompt: PendingUserInput = {
    ...prompt,
    questions: prompt.questions.slice(0, 2),
  };
  await act(async () => {
    renderer = create(
      <Questions
        activePrompt={twoQuestionPrompt}
        initialIndex={1}
        initialAnswers={{
          "question-0": { selectedOptionValues: ["Incremental"] },
          "question-1": { selectedOptionValues: ["Incremental"] },
        }}
        onSubmit={onSubmit}
      />,
    );
  });

  // Jump back to Q1 via step pill and change the answer.
  await clickButtonByAttr("data-pending-user-input-step", 0);
  expect(activeIndex()).toBe("0");
  await chooseOption("Rewrite (Recommended)");
  await act(async () => vi.advanceTimersByTime(300));
  expect(onSubmit).not.toHaveBeenCalled();

  await clickButtonByAttr("data-pending-user-input-primary-action");
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith(
    {
      "question-0": "Rewrite (Recommended)",
      "question-1": "Incremental",
    },
    "",
  );
});

it("keeps multi-select questions explicit with Next and Submit", async () => {
  const onSubmit = vi.fn();
  const multiSelectPrompt: PendingUserInput = {
    ...prompt,
    questions: [
      {
        id: "targets",
        header: "Targets",
        question: "Which environments should be updated?",
        options: [
          { label: "Staging", description: "Pre-production" },
          { label: "Production", description: "Live users" },
        ],
        multiSelect: true,
      },
    ],
  };
  await act(async () => {
    renderer = create(<Questions activePrompt={multiSelectPrompt} onSubmit={onSubmit} />);
  });

  await chooseOption("Staging");
  await chooseOption("Production");
  await act(async () => vi.advanceTimersByTime(300));
  expect(onSubmit).not.toHaveBeenCalled();

  await clickButtonByAttr("data-pending-user-input-primary-action");
  expect(onSubmit).toHaveBeenCalledWith({ targets: ["Staging", "Production"] }, "");
});

it("skips only the active question with its recommended option and advances or submits", async () => {
  const onSubmit = vi.fn();
  const twoQuestionPrompt: PendingUserInput = {
    ...prompt,
    questions: prompt.questions.slice(0, 2),
  };
  await act(async () => {
    renderer = create(<Questions activePrompt={twoQuestionPrompt} onSubmit={onSubmit} />);
  });

  // Skip Q1 -> selects Q1 recommended option and advances to Q2 without submitting.
  await clickButtonByAttr("data-pending-user-input-skip");
  expect(activeIndex()).toBe("1");
  expect(onSubmit).not.toHaveBeenCalled();

  // Skip Q2 (final unanswered question) -> selects Q2 recommended option and submits.
  await clickButtonByAttr("data-pending-user-input-skip");
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith(
    {
      "question-0": "Rewrite (Recommended)",
      "question-1": "Rewrite (Recommended)",
    },
    "",
  );
});

it("browses forward and back with header arrows without modifying answers and disables at bounds", async () => {
  const onSubmit = vi.fn();
  await act(async () => {
    renderer = create(<Questions onSubmit={onSubmit} />);
  });

  const getNavButton = (attr: string) =>
    renderer!.root.findAllByType("button").find((button) => button.props[attr] !== undefined)!;

  expect(activeIndex()).toBe("0");
  expect(getNavButton("data-pending-user-input-back").props.disabled).toBe(true);
  expect(getNavButton("data-pending-user-input-forward").props.disabled).toBe(false);

  await clickButtonByAttr("data-pending-user-input-forward");
  expect(activeIndex()).toBe("1");
  expect(getNavButton("data-pending-user-input-back").props.disabled).toBe(false);
  expect(getNavButton("data-pending-user-input-forward").props.disabled).toBe(false);

  await clickButtonByAttr("data-pending-user-input-forward");
  expect(activeIndex()).toBe("2");
  expect(getNavButton("data-pending-user-input-forward").props.disabled).toBe(true);

  await clickButtonByAttr("data-pending-user-input-back");
  expect(activeIndex()).toBe("1");
  expect(onSubmit).not.toHaveBeenCalled();
});
