import { RuntimeRequestId } from "@t3tools/contracts";
import { act, cloneElement, type ReactElement, type ReactNode, useState } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import {
  buildSkippedPendingUserInputDraftAnswer,
  SKIPPED_ANSWER,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";
import {
  ComposerPendingUserInputPanel,
  type QuestionAttachmentControls,
} from "./ComposerPendingUserInputPanel";

// The real tooltip needs a browser DOM.
vi.mock("../ui/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
  TooltipTrigger: ({ render, children }: { render: ReactElement; children: ReactNode }) =>
    cloneElement(render, {}, children),
  TooltipPopup: () => null,
}));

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
  const document = {
    addEventListener: vi.fn(),
    querySelector: () => null,
    removeEventListener: vi.fn(),
  };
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
    attachments?: QuestionAttachmentControls;
  },
) {
  const onSubmit = options?.onSubmit ?? vi.fn();
  function Harness() {
    const [questionIndex, setQuestionIndex] = useState(options?.initialQuestionIndex ?? 0);
    const [answers, setAnswers] = useState<Record<string, PendingUserInputDraftAnswer>>(
      options?.initialAnswers ?? {},
    );
    const [submitError, setSubmitError] = useState<string | null>(options?.submitError ?? null);
    return (
      <ComposerPendingUserInputPanel
        pendingUserInputs={[prompt]}
        respondingRequestIds={[]}
        answers={answers}
        questionIndex={questionIndex}
        submitError={submitError}
        attachments={options?.attachments}
        onClearSubmitError={() => setSubmitError(null)}
        onToggleOption={(questionId, optionValue) => {
          const question = prompt.questions.find((entry) => entry.id === questionId);
          if (!question) return;
          setAnswers((existing) => ({
            ...existing,
            [questionId]: togglePendingUserInputOptionSelection(
              question,
              existing[questionId],
              optionValue,
            ),
          }));
        }}
        onChangeCustomAnswer={(questionId, value) => {
          const question = prompt.questions.find((entry) => entry.id === questionId);
          if (!question) return;
          setAnswers((existing) => ({
            ...existing,
            [questionId]: setPendingUserInputCustomAnswer(existing[questionId], value, question),
          }));
        }}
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
        onSubmit={onSubmit}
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

const answerBox = () =>
  renderer!.root
    .findAllByType("textarea")
    .find((el) => el.props["data-pending-user-input-custom-input"] !== undefined)!;
const primaryButton = () =>
  renderer!.root
    .findAllByType("button")
    .find((btn) => btn.props["data-pending-user-input-primary-action"] !== undefined)!;
const typeAnswer = (value: string) =>
  act(async () => answerBox().props.onChange({ target: { value } }));

it("waits for the arrow after each pick, and sends text beside a pick as context", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(3));
  await act(async () => {
    renderer = create(<Harness />);
  });
  expect(primaryButton().props.disabled).toBe(true);

  await pickOption("Incremental");
  await act(async () => vi.advanceTimersByTime(1000));
  expect(activeIndex()).toBe(0);
  await typeAnswer("Keep rollback ready");
  expect(primaryButton().props["aria-label"]).toBe("Next question");
  await clickAttr("data-pending-user-input-primary-action");
  expect(activeIndex()).toBe(1);

  await waitPastGuard();
  await typeAnswer("Something else");
  await clickAttr("data-pending-user-input-primary-action");
  await waitPastGuard();
  await pickOption("Big bang");
  expect(onSubmit).not.toHaveBeenCalled();
  expect(primaryButton().props["aria-label"]).toBe("Send 3 answers");
  await clickAttr("data-pending-user-input-primary-action");
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith(
    {
      "question-0": "Incremental",
      "question-1": "Something else",
      "question-2": "Big bang",
    },
    expect.stringMatching(/: Keep rollback ready$/),
  );
});

it("sends the skip at once when there is only one question", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(1));
  await act(async () => {
    renderer = create(<Harness />);
  });
  await clickAttr("data-pending-user-input-skip");
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ "question-0": SKIPPED_ANSWER }, "");
});

it("picks with number keys, and the number after the last option opens Other", async () => {
  const { Harness } = createHarness(createPrompt(1));
  const focus = vi.fn();
  await act(async () => {
    renderer = create(<Harness />, {
      createNodeMock: (element) => (element.type === "textarea" ? { focus, style: {} } : null),
    });
  });
  for (const name of ["Input", "TextArea", "Select", "Button", ""]) {
    vi.stubGlobal(`HTML${name}Element`, class {});
  }
  const press = (key: string) =>
    act(async () => {
      const calls = vi.mocked(document.addEventListener).mock.calls;
      const handler = calls.findLast(([type]) => type === "keydown")![1] as (e: unknown) => void;
      handler({ key, target: null, composedPath: () => [], preventDefault: vi.fn() });
    });
  await press("2");
  const selected = renderer!.root
    .findAllByType("button")
    .filter((btn) => btn.props["data-option-selected"] === "true");
  expect(selected.map((btn) => btn.props["data-pending-user-input-option"])).toEqual(["Big bang"]);
  expect(focus).not.toHaveBeenCalled();
  await press("3");
  expect(focus).toHaveBeenCalledOnce();
});

it("adds, retries and removes files, and takes a pasted screenshot", async () => {
  const controls = {
    items: [
      { id: "a", name: "ok.png", status: "ready" as const },
      { id: "b", name: "bad.pdf", status: "failed" as const },
    ],
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onRetry: vi.fn(),
  };
  const { Harness } = createHarness(createPrompt(1), { attachments: controls });
  await act(async () => {
    renderer = create(<Harness />);
  });
  await clickAttr("aria-label", "Remove ok.png");
  await clickAttr("aria-label", "Upload bad.pdf again");
  expect(controls.onRemove).toHaveBeenCalledWith("a");
  expect(controls.onRetry).toHaveBeenCalledWith("b");

  const shot = new File(["x"], "shot.png", { type: "image/png" });
  const preventDefault = vi.fn();
  await act(async () =>
    answerBox().props.onPaste({
      preventDefault,
      clipboardData: { files: [shot], items: [], getData: () => "" },
    }),
  );
  expect(controls.onAdd).toHaveBeenCalledExactlyOnceWith([shot]);
  expect(preventDefault).toHaveBeenCalled();
});

it("ignores a double click and a click right after the question changed", async () => {
  const { Harness } = createHarness(createPrompt(2));
  await act(async () => {
    renderer = create(<Harness />);
  });
  await pickOption("Incremental", 2);
  expect(primaryButton().props.disabled).toBe(true);
  await pickOption("Incremental");
  await clickAttr("data-pending-user-input-primary-action");
  expect(activeIndex()).toBe(1);
  await pickOption("Big bang");
  expect(primaryButton().props.disabled).toBe(true);
  await waitPastGuard();
  await pickOption("Big bang");
  expect(primaryButton().props.disabled).toBe(false);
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

it("points back to blank questions from the last one", async () => {
  const { Harness, onSubmit } = createHarness(createPrompt(3), {
    initialQuestionIndex: 2,
  });
  await act(async () => {
    renderer = create(<Harness />);
  });

  await pickOption("Incremental");
  expect(primaryButton().props["aria-label"]).toBe("Answer 2 more");
  await clickAttr("data-pending-user-input-primary-action");
  expect(activeIndex()).toBe(0);
  expect(onSubmit).not.toHaveBeenCalled();
});

it("opens a question from the progress bar", async () => {
  const { Harness } = createHarness(createPrompt(3), {
    initialQuestionIndex: 1,
    initialAnswers: { "question-0": { selectedOptionValues: ["Incremental"] } },
  });
  await act(async () => {
    renderer = create(<Harness />);
  });
  const step = renderer!.root
    .findAllByType("button")
    .find((btn) => btn.props["data-pending-user-input-step"] === 0);
  expect(step?.props["aria-label"]).toContain("answered: Incremental");
  await clickAttr("data-pending-user-input-step", 0);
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
    refreshed.props.onKeyDown({
      key: "Enter",
      shiftKey: false,
      preventDefault: vi.fn(),
    });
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
