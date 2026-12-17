import { RuntimeRequestId } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";
import type { PendingUserInputDraftAnswer } from "../../pendingUserInput";
import type { PendingUserInput } from "../../session-logic";

const prompt: PendingUserInput = {
  requestId: RuntimeRequestId.make("request-1"),
  responseCapability: "live" as const,
  createdAt: "2026-08-15T00:00:00.000Z",
  questions: [
    {
      id: "question-1",
      header: "Approach",
      question: "Which approach should the migration take?",
      options: [
        { label: "Incremental", description: "Move one module at a time" },
        { label: "Big bang", description: "Move everything in one release" },
      ],
      multiSelect: false,
    },
  ],
  dismissible: true,
};

const multiQuestionPrompt: PendingUserInput = {
  ...prompt,
  requestId: RuntimeRequestId.make("request-multi"),
  questions: [
    prompt.questions[0]!,
    {
      id: "question-2",
      header: "Rollout",
      question: "How should we ship it?",
      options: [
        { label: "Canary (Recommended)", description: "Start with 10% of users" },
        { label: "All at once", description: "Ship to everyone immediately" },
      ],
      multiSelect: false,
    },
  ],
};

function renderPanel(
  pendingUserInput: PendingUserInput = prompt,
  options?: {
    cacheNote?: string | null;
    answers?: Record<string, PendingUserInputDraftAnswer>;
    questionIndex?: number;
    additionalContext?: string;
  },
) {
  return renderToStaticMarkup(
    <ComposerPendingUserInputPanel
      cacheNote={options?.cacheNote ?? null}
      pendingUserInputs={[pendingUserInput]}
      respondingRequestIds={[]}
      answers={options?.answers ?? {}}
      questionIndex={options?.questionIndex ?? 0}
      additionalContext={options?.additionalContext}
      onToggleOption={() => {}}
      onAdvance={() => {}}
      onDismiss={() => {}}
    />,
  );
}

describe("ComposerPendingUserInputPanel", () => {
  it("renders the header as a disclosure control for the question body", () => {
    const markup = renderPanel();

    const toggle = markup.match(/<button[^>]*data-pending-user-input-toggle="[^"]*"[^>]*>/)?.[0];
    expect(toggle).toBeDefined();
    expect(toggle).toContain('data-pending-user-input-toggle="expanded"');
    expect(toggle).toContain('aria-expanded="true"');
    expect(toggle).toContain('type="button"');

    const controlledId = toggle?.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controlledId).toBeDefined();
    expect(markup).toMatch(new RegExp(`<div[^>]*\\sid="${controlledId}"`));
  });

  it("shows the cache note only when one is given", () => {
    expect(renderPanel()).not.toContain("Cache ended");
    expect(
      renderPanel(prompt, {
        cacheNote: "Cache ended while this waited. Your answer may cost more.",
      }),
    ).toContain("Cache ended while this waited.");
  });

  it("offers a visible Skip control for live and async questions", () => {
    expect(renderPanel()).toContain("data-pending-user-input-skip");
    const live = renderPanel({ ...prompt, dismissible: false });
    expect(live).toContain("data-pending-user-input-skip");
    expect(live).toContain(">Skip<");
    expect(
      renderPanel({ ...prompt, dismissible: false, responseCapability: "not_resumable" }),
    ).not.toContain("data-pending-user-input-skip");
  });

  it("starts expanded so the question, options, and inline Type your own row are visible", () => {
    const markup = renderPanel();

    expect(markup).toContain("Approach");
    expect(markup).toContain("Which approach should the migration take?");
    expect(markup).toContain("Incremental");
    expect(markup).toContain("Big bang");
    expect(markup).toContain("data-pending-user-input-custom-trigger");
    expect(markup).toContain("Type your own");

    const choiceOnly = renderPanel({
      ...prompt,
      questions: [{ ...prompt.questions[0]!, allowCustomAnswer: false }],
    });
    expect(choiceOnly).not.toContain("data-pending-user-input-custom-trigger");
  });

  it("keeps Skip as its own button, outside the disclosure button", () => {
    const markup = renderPanel();
    const toggleStart = markup.search(/<button[^>]*data-pending-user-input-toggle/);
    const toggleEnd = markup.indexOf("</button>", toggleStart);
    expect(markup.slice(toggleStart, toggleEnd)).not.toContain("Skip");
    expect(markup).toMatch(/<button[^>]*data-pending-user-input-skip/);
  });

  it("renders subtle progress dots and top-right step arrows for multi-question prompts", () => {
    expect(renderPanel()).not.toContain("data-pending-user-input-steps");
    expect(renderPanel()).not.toContain("data-pending-user-input-back");
    expect(renderPanel()).not.toContain("data-pending-user-input-forward");

    const markup = renderPanel(multiQuestionPrompt, {
      questionIndex: 1,
      answers: {
        "question-1": { selectedOptionValues: ["Incremental"] },
      },
    });
    expect(markup).toContain("Question 2 of 2");
    expect(markup).toContain("Rollout");
    expect(markup).not.toContain("Waiting on your answer");
    expect(markup).toContain("data-pending-user-input-steps");
    expect(markup).toContain('role="tablist"');
    expect(markup).toContain('data-pending-user-input-step="0" data-step-answered="true"');
    expect(markup).toContain('data-pending-user-input-step="1" data-step-answered="false"');
    expect(markup).not.toContain("border-primary");
    expect(markup).toContain("data-pending-user-input-back");
    expect(markup).toContain("data-pending-user-input-forward");
  });

  it("uses solid-fill state badge tokens for Recommended and keeps at most one filled primary button", () => {
    const recommended = renderPanel(
      {
        ...prompt,
        questions: [
          {
            ...prompt.questions[0]!,
            multiSelect: true,
            options: [
              { label: "Incremental (Recommended)", description: "Move one module at a time" },
              { label: "Big bang", description: "Move everything in one release" },
            ],
          },
        ],
      },
      {
        answers: {
          "question-1": { selectedOptionValues: ["Incremental (Recommended)"] },
        },
      },
    );
    const badge = recommended.match(
      /<span[^>]*data-recommended-option[^>]*>Recommended<\/span>/,
    )?.[0];
    expect(badge).toBeDefined();
    expect(badge).toContain("bg-state");
    expect(badge).toContain("text-state-foreground");
    expect(badge).not.toContain("bg-primary/10");
    expect(badge).not.toContain("text-primary");
    expect(recommended).not.toContain("bg-primary/10");
    const filledPrimaryButtons =
      recommended.match(/<button[^>]*class="[^"]*(?:^|\s)bg-primary(?:\s|")[^"]*"/g) ?? [];
    expect(filledPrimaryButtons).toHaveLength(1);
  });

  it("renders the footer Add message pill and omits Use recommended", () => {
    const markup = renderPanel();
    expect(markup).toContain("data-pending-user-input-context-toggle");
    expect(markup).toContain("Add message");
    expect(markup).not.toContain("data-pending-user-input-context-indicator");
    expect(markup).not.toContain("data-pending-user-input-use-recommended");
    expect(markup).not.toContain("Use recommended");

    const withContext = renderPanel(prompt, { additionalContext: "Keep migrations reversible" });
    expect(withContext).toContain("Message added");
    expect(withContext).toContain("data-pending-user-input-context-indicator");
  });

  it("shows explanations at a readable size and hides key hints on phones", () => {
    const markup = renderPanel();
    expect(markup).toMatch(/text-sm[^"]*">Move one module at a time</);
    expect(markup).toMatch(/<kbd[^>]*max-sm:hidden/);
  });

  it("draws a border on each preset option so it reads as tappable", () => {
    const options =
      renderPanel().match(/<button[^>]*data-pending-user-input-option="[^"]*"[^>]*>/g) ?? [];
    expect(options).toHaveLength(2);
    for (const option of options) expect(option).toMatch(/\bborder\b/);
  });
});
