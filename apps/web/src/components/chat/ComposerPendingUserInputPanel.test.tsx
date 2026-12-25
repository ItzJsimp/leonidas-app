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
    additionalContext?: string;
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
      additionalContext={overrides?.additionalContext}
      collapsed={overrides?.collapsed}
      submitError={overrides?.submitError}
      onToggleOption={vi.fn()}
      onChangeCustomAnswer={vi.fn()}
      onChangeAdditionalContext={vi.fn()}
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

  it("renders expanded with prompt, unified 1/2 index options, and merged Type your own composer", () => {
    const markup = renderPanel();
    expect(markup).toContain("Which migration path should we take?");
    expect(markup).toContain("Move one module at a time");
    expect(markup).toContain("data-pending-user-input-merged-composer");
    expect(markup).toContain("data-pending-user-input-custom-input");
    expect(markup).toContain("Type your own answer...");
    expect(markup).toContain('role="radiogroup"');
    expect(markup).toContain('role="radio"');
    // Hides multi-step chrome on 1-of-1 prompts
    expect(markup).not.toContain("data-pending-user-input-steps");
    expect(markup).not.toContain("data-pending-user-input-count");
    expect(markup).not.toContain("data-pending-user-input-back");
    expect(markup).not.toContain("data-pending-user-input-forward");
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
    expect(markup).toContain("3/3");
    expect(markup).toContain("Notifications");
    expect(markup).toContain("1 of 3 answered · 1 skipped");
    expect(markup).toContain("data-pending-user-input-review-toggle");
    expect(markup).toContain("data-pending-user-input-back");
    expect(markup).toContain("data-pending-user-input-forward");
  });

  it("switches the merged composer into Note mode on the final step when an option is selected", () => {
    const markup = renderPanel(multiQuestionPrompt, {
      questionIndex: 2,
      answers: {
        "question-1": { selectedOptionValues: ["Incremental"] },
        "question-2": { selectedOptionValues: ["Canary (Recommended)"] },
        "question-3": { selectedOptionValues: ["Direct replies"] },
      },
    });
    expect(markup).toContain('data-note-mode="true"');
    expect(markup).toContain("data-pending-user-input-note-badge");
    expect(markup).toContain("Add a note (optional), or press Enter to send...");
    expect(markup).toContain("Send 3 answers");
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

  it("renders Note mode for allowCustomAnswer=false questions so users can still attach context", () => {
    const choiceOnly: PendingUserInput = {
      ...prompt,
      questions: [{ ...prompt.questions[0]!, allowCustomAnswer: false }],
    };
    const markup = renderPanel(choiceOnly);
    expect(markup).toContain('data-note-mode="true"');
    expect(markup).toContain("Add a note with your choice (optional)...");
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

  it("draws a border on each preset option and hides the slash key hint on phones", () => {
    const markup = renderPanel();
    const options = markup.match(/<button[^>]*data-pending-user-input-option="[^"]*"[^>]*>/g) ?? [];
    expect(options).toHaveLength(2);
    for (const option of options) expect(option).toMatch(/\bborder\b/);
    expect(markup).toMatch(/<kbd[^>]*max-sm:hidden[^>]*>\/<\/kbd>/);
  });
});
