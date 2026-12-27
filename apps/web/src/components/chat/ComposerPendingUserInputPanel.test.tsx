import { RuntimeRequestId } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  buildSkippedPendingUserInputDraftAnswer,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";

beforeEach(() => vi.stubGlobal("window", {}));
afterEach(() => vi.unstubAllGlobals());

const prompt: PendingUserInput = {
  requestId: RuntimeRequestId.make("user-input-1"),
  createdAt: "2026-09-05T00:00:00.000Z",
  dismissible: false,
  responseCapability: "live",
  questions: [
    {
      id: "question-1",
      header: "Approach",
      question: "Which migration path should we take?",
      options: [
        { label: "Incremental", description: "Move one module at a time" },
        { label: "Big bang", description: "Move everything in one release" },
      ],
      multiSelect: false,
    },
  ],
};

const multiQuestionPrompt: PendingUserInput = {
  ...prompt,
  requestId: RuntimeRequestId.make("user-input-multi"),
  questions: [
    prompt.questions[0]!,
    {
      id: "question-2",
      header: "Rollout",
      question: "How should we roll out the change?",
      options: [
        { label: "Canary (Recommended)", description: "Start with 10% of users" },
        { label: "All at once", description: "Enable for everyone immediately" },
      ],
      multiSelect: false,
    },
    {
      id: "question-3",
      header: "Notifications",
      question: "Which alerts should wake your desktop?",
      options: [
        { label: "Direct replies", description: "Only mentions and direct messages" },
        { label: "All mail", description: "Every inbox message" },
      ],
      multiSelect: false,
    },
  ],
};

function renderPanel(
  activePrompt: PendingUserInput = prompt,
  overrides?: {
    answers?: Record<string, PendingUserInputDraftAnswer>;
    questionIndex?: number;
    collapsed?: boolean;
    submitError?: string | null;
  },
) {
  return renderToStaticMarkup(
    <ComposerPendingUserInputPanel
      pendingUserInputs={[activePrompt]}
      respondingRequestIds={[]}
      answers={overrides?.answers ?? {}}
      questionIndex={overrides?.questionIndex ?? 0}
      collapsed={overrides?.collapsed}
      submitError={overrides?.submitError}
      onToggleOption={vi.fn()}
      onChangeCustomAnswer={vi.fn()}
      onSelectQuestionIndex={vi.fn()}
      onSkipQuestion={vi.fn()}
      onSubmit={vi.fn()}
      onAdvance={vi.fn()}
      onDismiss={vi.fn()}
    />,
  );
}

describe("ComposerPendingUserInputPanel", () => {
  it("renders a Skip button for live and async questions", () => {
    expect(renderPanel(prompt)).toContain("data-pending-user-input-skip");
    expect(renderPanel({ ...prompt, dismissible: true })).toContain("data-pending-user-input-skip");
  });

  it("letters the options, ends with Other, and drops the old footer text", () => {
    const markup = renderPanel();
    const badges = [
      ...markup.matchAll(/aria-hidden="true" class="[^"]*font-mono[^"]*">([A-Z0-9])</g),
    ];
    expect(badges.map((match) => match[1])).toEqual(["A", "B", "C"]);
    expect(markup).toContain("Other: type your own answer");
    expect(markup).toContain('aria-label="Send answer"');
    expect(markup).toContain('role="radiogroup"');
    for (const gone of ["Pick an option", "<kbd", "Review", "Ready to send"]) {
      expect(markup).not.toContain(gone);
    }
    expect(markup).not.toContain("data-pending-user-input-steps");
    expect(markup).not.toContain("data-pending-user-input-count");
  });

  it("shows Why and Wins when on their own lines, and plain text as it is", () => {
    const markup = renderPanel({
      ...prompt,
      questions: [
        {
          ...prompt.questions[0]!,
          options: [
            { label: "A: Fast", description: "Why: one step. Wins when: you hurry." },
            { label: "B: Safe", description: "Two steps" },
          ],
        },
      ],
    });
    expect(markup).toMatch(/>Why <\/span>one step\./);
    expect(markup).toMatch(/>Wins when <\/span>you hurry\./);
    expect(markup).toContain(">Fast<");
    expect(markup).not.toContain("A: Fast<");
    expect(markup).toContain("Two steps");
  });

  it("renders the top 4-state segmented bar, compact count pill, and header arrows for multi-question prompts", () => {
    const markup = renderPanel(multiQuestionPrompt, {
      questionIndex: 2,
      answers: {
        "question-1": { selectedOptionValues: ["Incremental"] },
        "question-2": buildSkippedPendingUserInputDraftAnswer(),
      },
    });
    expect(markup).toContain("data-pending-user-input-steps");
    expect(markup).toContain('data-pending-user-input-step="0" data-step-state="answered"');
    expect(markup).toContain('data-pending-user-input-step="1" data-step-state="skipped"');
    expect(markup).toContain('data-pending-user-input-step="2" data-step-state="active"');
    expect(markup).toContain('aria-current="step"');
    expect(markup).toContain("3 of 3");
    expect(markup).toContain("data-pending-user-input-back");
    expect(markup).toContain("data-pending-user-input-forward");
  });

  it("offers context once an option is picked, with one red send button", () => {
    const markup = renderPanel(multiQuestionPrompt, {
      questionIndex: 2,
      answers: {
        "question-1": { selectedOptionValues: ["Incremental"] },
        "question-2": { selectedOptionValues: ["Canary (Recommended)"] },
        "question-3": { selectedOptionValues: ["Direct replies"] },
      },
    });
    expect(markup).toContain("Add context (optional)");
    expect(markup).toContain('aria-label="Send 3 answers"');
    const filledPrimaryButtons =
      markup.match(/<button[^>]*class="[^"]*(?:^|\s)bg-primary(?:\s|")[^"]*"/g) ?? [];
    expect(filledPrimaryButtons).toHaveLength(1);
  });

  it("uses solid-fill state badge tokens for Recommended and omits Use recommended", () => {
    const markup = renderPanel(multiQuestionPrompt, { questionIndex: 1 });
    const badge = markup.match(/<span[^>]*data-recommended-option[^>]*>Recommended<\/span>/)?.[0];
    expect(badge).toBeDefined();
    expect(badge).toContain("bg-state");
    expect(badge).toContain("text-state-foreground");
    expect(markup).not.toContain("Use recommended");
    expect(markup).not.toContain("data-pending-user-input-use-recommended");
  });

  it("takes context, not an answer, when the question allows only its options", () => {
    const markup = renderPanel(
      { ...prompt, questions: [{ ...prompt.questions[0]!, allowCustomAnswer: false }] },
      { answers: { "question-1": { customAnswer: "a note" } } },
    );
    expect(markup).toContain("Add context (optional)");
    expect(markup).toContain('data-other-is-answer="false"');
  });

  it("renders a compact collapsed pill with Resume and a non-destructive retry error banner", () => {
    const collapsedMarkup = renderPanel(multiQuestionPrompt, {
      collapsed: true,
      answers: { "question-1": { selectedOptionValues: ["Incremental"] } },
    });
    expect(collapsedMarkup).toContain('data-pending-user-input-collapsed="true"');
    expect(collapsedMarkup).toContain("Leonidas has 3 questions");
    expect(collapsedMarkup).toContain("1/3 answered");
    expect(collapsedMarkup).toContain("Resume");

    const errorMarkup = renderPanel(prompt, {
      answers: { "question-1": { selectedOptionValues: ["Incremental"] } },
      submitError: "Connection lost",
    });
    expect(errorMarkup).toContain("data-pending-user-input-error");
    expect(errorMarkup).toContain("Could not send answers");
    expect(errorMarkup).toContain("Connection lost");
    expect(errorMarkup).toContain("data-pending-user-input-retry");
  });

  it("draws a border on each preset option", () => {
    const options =
      renderPanel().match(/<button[^>]*data-pending-user-input-option="[^"]*"[^>]*>/g) ?? [];
    expect(options).toHaveLength(2);
    for (const option of options) expect(option).toMatch(/\bborder\b/);
  });
});
