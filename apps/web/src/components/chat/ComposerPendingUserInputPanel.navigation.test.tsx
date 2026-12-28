import { RuntimeRequestId } from "@t3tools/contracts";
import { act, useState, type ReactElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  buildSkippedPendingUserInputDraftAnswer,
  SKIPPED_ANSWER,
  setPendingUserInputInlineCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";

vi.mock("~/components/twoState/Tip", () => ({
  Tip: (props: { children: ReactElement }) => props.children,
}));

function createPrompt(count: number): PendingUserInput {
  return {
    requestId: RuntimeRequestId.make(`nav-${count}`),
    createdAt: "2026-09-05T00:00:00.000Z",
    dismissible: false,
    responseCapability: "live",
    questions: Array.from({ length: count }, (_, index) => ({
      id: `question-${index}`,
      header: `Topic ${index + 1}`,
      question: `Pick answer ${index + 1}?`,
      options: [
        { label: "Incremental", description: "One module at a time" },
        { label: "Big bang", description: "Everything at once" },
      ],
      multiSelect: false,
    })),
  };
}

let renderer: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-05T00:00:00.000Z"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const document = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", {
    document,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function createHarness(
  prompt: PendingUserInput,
  options?: {
    onSubmit?: (answers: Record<string, string | string[]>, additionalContext: string) => void;
    initialAnswers?: Record<string, PendingUserInputDraftAnswer>;
    initialQuestionIndex?: number;
    submitError?: string | null;
  },
) {
  const onSubmit = options?.onSubmit ?? vi.fn();
  function Harness() {
    const [questionIndex, setQuestionIndex] = useState(options?.initialQuestionIndex ?? 0);
    const [answers, setAnswers] = useState<Record<string, PendingUserInputDraftAnswer>>(
      options?.initialAnswers ?? {},
    );
    const [additionalContext, setAdditionalContext] = useState("");
    const [submitError, setSubmitError] = useState<string | null>(options?.submitError ?? null);
    return (
      <ComposerPendingUserInputPanel
        pendingUserInputs={[prompt]}
        respondingRequestIds={[]}
        answers={answers}
        questionIndex={questionIndex}
        additionalContext={additionalContext}
        submitError={submitError}
        onClearSubmitError={() => setSubmitError(null)}
        onToggleOption={(questionId, optionValue) => {
          const question = prompt.questions.find((entry) => entry.id === questionId);
          if (!question) return;
          setAnswers((existing) => {
            const next = togglePendingUserInputOptionSelection(
              question,
              existing[questionId],
              optionValue,
            );
            const normalized =
              !question.multiSelect &&
              question.initialAnswer === undefined &&
              (next.selectedOptionValues?.length ?? 0) > 0
                ? { ...next, customAnswer: "" }
                : next;
            return { ...existing, [questionId]: normalized };
          });
        }}
        onChangeCustomAnswer={(questionId, value) => {
          const question = prompt.questions.find((entry) => entry.id === questionId);
          if (!question) return;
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
        onSelectQuestionIndex={setQuestionIndex}
        onSkipQuestion={(questionId, optionValue) => {
          setAnswers((existing) => ({
            ...existing,
            [questionId]:
              optionValue !== null
                ? { selectedOptionValues: [optionValue], customAnswer: "" }
                : buildSkippedPendingUserInputDraftAnswer(),
          }));
        }}
        onSubmit={(submittedAnswers) => {
          if (submittedAnswers) {
            onSubmit(submittedAnswers, additionalContext);
          }
        }}
        onAdvance={() =>
          setQuestionIndex((current) => Math.min(current + 1, prompt.questions.length - 1))
        }
        onDismiss={vi.fn()}
      />
    );
  }
  return { Harness, onSubmit };
}

const activeIndex = () => {
  const card = renderer!.root
    .findAllByType("div")
    .find((node) => node.props["data-pending-user-input-active-index"] !== undefined);
  return Number(card?.props["data-pending-user-input-active-index"]);
};

const waitPastGuard = async () => {
  await act(async () => {
    vi.advanceTimersByTime(350);
  });
};

const pickOption = async (label: string, detail = 1) => {
  const button = renderer!.root
    .findAllByType("button")
    .find((btn) => btn.props["data-pending-user-input-option"] === label);
  expect(button).toBeDefined();
  await act(async () => {
    button!.props.onClick({ detail });
  });
};

const clickAttr = async (attr: string, value?: string | number) => {
  const button = renderer!.root.findAllByType("button").find((btn) => {
    if (value === undefined) return btn.props[attr] !== undefined;
    return btn.props[attr] === value;
  });
  expect(button).toBeDefined();
  await act(async () => {
    button!.props.onClick({ detail: 1 });
  });
};

it("auto-advances Q1..Q(N-1) after 150ms, stays on final step in reversible Note mode, and submits on Send", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(3));
  await act(async () => {
    renderer = create(<Harness />);
  });

  // Q1 -> auto-advances to Q2
  await pickOption("Incremental");
  expect(activeIndex()).toBe(0);
  await act(async () => {
    vi.advanceTimersByTime(150);
  });
  expect(activeIndex()).toBe(1);

  // Past 300ms step-change guard, pick Q2 -> auto-advances to Q3
  await waitPastGuard();
  await pickOption("Big bang");
  await act(async () => {
    vi.advanceTimersByTime(150);
  });
  expect(activeIndex()).toBe(2);

  // On final step Q3, picking selects in place (NEVER auto-submits!) and enables Note mode
  await waitPastGuard();
  await pickOption("Incremental");
  await act(async () => {
    vi.advanceTimersByTime(500);
  });
  expect(onSubmit).not.toHaveBeenCalled();

  const mergedComposer = renderer!.root
    .findAllByType("div")
    .find((node) => node.props["data-pending-user-input-merged-composer"] !== undefined);
  expect(mergedComposer?.props["data-note-mode"]).toBe("true");

  // Toggle-deselect on Q3 exits Note mode so user is never trapped
  await pickOption("Incremental");
  const afterDeselect = renderer!.root
    .findAllByType("div")
    .find((node) => node.props["data-pending-user-input-merged-composer"] !== undefined);
  expect(afterDeselect?.props["data-note-mode"]).toBe("false");

  // Re-select Q3, add an optional note, and click Send
  await pickOption("Incremental");
  const textarea = renderer!.root
    .findAllByType("textarea")
    .find((el) => el.props["data-pending-user-input-custom-input"] !== undefined)!;
  await act(async () => {
    textarea.props.onChange({ target: { value: "Keep rollback ready" } });
  });
  await clickAttr("data-pending-user-input-primary-action");
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith(
    {
      "question-0": "Incremental",
      "question-1": "Big bang",
      "question-2": "Incremental",
    },
    "Keep rollback ready",
  );
});

it("guards against accidental clicks within 300ms of step change and ignores double clicks", async () => {
  const { Harness } = createHarness(createPrompt(3));
  await act(async () => {
    renderer = create(<Harness />);
  });

  // Double-click (detail: 2) on Q1 is ignored
  await pickOption("Incremental", 2);
  await act(async () => {
    vi.advanceTimersByTime(200);
  });
  expect(activeIndex()).toBe(0);

  // Single click advances to Q2
  await pickOption("Incremental", 1);
  await act(async () => {
    vi.advanceTimersByTime(150);
  });
  expect(activeIndex()).toBe(1);

  // Immediate click within 300ms after arriving on Q2 is ignored by misclick guard
  await pickOption("Big bang", 1);
  await act(async () => {
    vi.advanceTimersByTime(200);
  });
  expect(activeIndex()).toBe(1);

  // After 300ms guard expires, click works normally
  await act(async () => {
    vi.advanceTimersByTime(150);
  });
  await pickOption("Big bang", 1);
  await act(async () => {
    vi.advanceTimersByTime(150);
  });
  expect(activeIndex()).toBe(2);
});

it("marks skipped questions honestly with SKIPPED_ANSWER and dashed rail state instead of picking option 0", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(2));
  await act(async () => {
    renderer = create(<Harness />);
  });

  await clickAttr("data-pending-user-input-skip");
  expect(activeIndex()).toBe(1);

  const step0 = renderer!.root
    .findAllByType("button")
    .find((btn) => btn.props["data-pending-user-input-step"] === 0);
  expect(step0?.props["data-step-state"]).toBe("skipped");

  await waitPastGuard();
  await pickOption("Big bang");
  await clickAttr("data-pending-user-input-primary-action");
  expect(onSubmit).toHaveBeenCalledWith(
    {
      "question-0": SKIPPED_ANSWER,
      "question-1": "Big bang",
    },
    "",
  );
});

it("shows Review N unanswered on the final step when earlier questions are blank and jumps there", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(3), {
    initialQuestionIndex: 2,
  });
  await act(async () => {
    renderer = create(<Harness />);
  });

  await pickOption("Incremental");
  const primary = renderer!.root
    .findAllByType("button")
    .find((btn) => btn.props["data-pending-user-input-primary-action"] !== undefined)!;
  expect(primary.children.join("")).toContain("Review 2 unanswered");

  await act(async () => {
    primary.props.onClick({ detail: 1 });
  });
  expect(activeIndex()).toBe(0);
  expect(onSubmit).not.toHaveBeenCalled();
});

it("toggles the on-demand Review drawer and jumps to a selected step", async () => {
  const { Harness } = createHarness(createPrompt(3), {
    initialQuestionIndex: 1,
    initialAnswers: {
      "question-0": { selectedOptionValues: ["Incremental"] },
    },
  });
  await act(async () => {
    renderer = create(<Harness />);
  });

  await clickAttr("data-pending-user-input-review-toggle");
  const drawer = renderer!.root
    .findAllByType("div")
    .find((node) => node.props["data-pending-user-input-review-drawer"] !== undefined);
  expect(drawer).toBeDefined();

  await clickAttr("data-pending-user-input-review-row", 0);
  expect(activeIndex()).toBe(0);
});

it("advances custom typed answers with Enter/Next on earlier steps and submits on the final step", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(2));
  await act(async () => {
    renderer = create(<Harness />);
  });

  const input1 = renderer!.root
    .findAllByType("textarea")
    .find((el) => el.props["data-pending-user-input-custom-input"] !== undefined)!;
  await act(async () => {
    input1.props.onChange({ target: { value: "Hybrid path" } });
  });
  await clickAttr("data-pending-user-input-primary-action");
  expect(activeIndex()).toBe(1);

  const input2 = renderer!.root
    .findAllByType("textarea")
    .find((el) => el.props["data-pending-user-input-custom-input"] !== undefined)!;
  await act(async () => {
    input2.props.onChange({ target: { value: "Gradual rollout" } });
  });
  await act(async () => {
    const refreshed = renderer!.root
      .findAllByType("textarea")
      .find((el) => el.props["data-pending-user-input-custom-input"] !== undefined)!;
    const enter = { key: "Enter", shiftKey: false, preventDefault: vi.fn() };
    // Enter that picks an IME word is not a submit.
    refreshed.props.onKeyDown({ ...enter, nativeEvent: { isComposing: true } });
    expect(onSubmit).not.toHaveBeenCalled();
    refreshed.props.onKeyDown({ ...enter, nativeEvent: { isComposing: false } });
  });
  expect(onSubmit).toHaveBeenCalledWith(
    {
      "question-0": "Hybrid path",
      "question-1": "Gradual rollout",
    },
    "",
  );
});

it("keeps multi-select explicit with Next and Send, and supports browsing with header arrows", async () => {
  const multiPrompt: PendingUserInput = {
    requestId: RuntimeRequestId.make("multi-select-1"),
    createdAt: "2026-09-05T00:00:00.000Z",
    dismissible: false,
    responseCapability: "live",
    questions: [
      {
        id: "targets",
        header: "Targets",
        question: "Which environments?",
        multiSelect: true,
        options: [
          { label: "Staging", description: "Pre-prod" },
          { label: "Production", description: "Live users" },
        ],
      },
      {
        id: "window",
        header: "Window",
        question: "Which deploy window?",
        options: [{ label: "Off-peak", description: "Overnight" }],
        multiSelect: false,
      },
    ],
  };
  const { Harness, onSubmit } = createHarness(multiPrompt);
  await act(async () => {
    renderer = create(<Harness />);
  });

  const backBtn = renderer!.root
    .findAllByType("button")
    .find((btn) => btn.props["data-pending-user-input-back"] !== undefined)!;
  const fwdBtn = renderer!.root
    .findAllByType("button")
    .find((btn) => btn.props["data-pending-user-input-forward"] !== undefined)!;
  expect(backBtn.props.disabled).toBe(true);
  expect(fwdBtn.props.disabled).toBe(false);

  await pickOption("Staging");
  await pickOption("Production");
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  expect(activeIndex()).toBe(0);

  await clickAttr("data-pending-user-input-primary-action");
  expect(activeIndex()).toBe(1);

  await waitPastGuard();
  await pickOption("Off-peak");
  await clickAttr("data-pending-user-input-primary-action");
  expect(onSubmit).toHaveBeenCalledWith(
    {
      targets: ["Staging", "Production"],
      window: "Off-peak",
    },
    "",
  );
});

it("collapses into a compact pill, preserves answers on Resume, and retries non-destructively on error", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(1), {
    initialAnswers: {
      "question-0": { selectedOptionValues: ["Incremental"] },
    },
    submitError: "Gateway timeout",
  });
  await act(async () => {
    renderer = create(<Harness />);
  });

  await clickAttr("data-pending-user-input-collapse");
  expect(
    renderer!.root
      .findAllByType("button")
      .find((btn) => btn.props["data-pending-user-input-resume"] !== undefined),
  ).toBeDefined();

  await clickAttr("data-pending-user-input-resume");
  await clickAttr("data-pending-user-input-retry");
  expect(onSubmit).toHaveBeenCalledWith({ "question-0": "Incremental" }, "");
});

it("does not undo manual back navigation with a stale auto-advance timer", async () => {
  const { Harness } = createHarness(createPrompt(3));
  await act(async () => {
    renderer = create(<Harness />);
  });

  await pickOption("Incremental");
  await clickAttr("data-pending-user-input-forward");
  expect(activeIndex()).toBe(1);
  await clickAttr("data-pending-user-input-back");
  expect(activeIndex()).toBe(0);

  await act(async () => {
    vi.advanceTimersByTime(500);
  });
  expect(activeIndex()).toBe(0);
});
