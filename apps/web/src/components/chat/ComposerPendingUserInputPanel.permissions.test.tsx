import { RuntimeRequestId } from "@t3tools/contracts";
import { act, type ReactElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";

import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";

vi.mock("~/components/twoState/Tip", () => ({
  Tip: (props: { children: ReactElement }) => props.children,
}));

it("cancels an earlier step's pending auto-advance on revocation and resumes after a new grant", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const document = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", {
    document,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
  const onToggleOption = vi.fn();
  const onSelectQuestionIndex = vi.fn();
  const onAdvance = vi.fn();
  const onDismiss = vi.fn();
  const prompt = {
    requestId: RuntimeRequestId.make("scoped-answer"),
    createdAt: "2026-09-05T00:00:00.000Z",
    dismissible: false,
    responseCapability: "live" as const,
    questions: [
      {
        id: "approach",
        header: "Approach",
        question: "Which approach?",
        options: [{ label: "Incremental", description: "One module at a time" }],
        allowCustomAnswer: false,
        multiSelect: false,
      },
      {
        id: "rollout",
        header: "Rollout",
        question: "Which rollout?",
        options: [{ label: "Canary", description: "10% first" }],
        allowCustomAnswer: false,
        multiSelect: false,
      },
    ],
  };
  const panel = (disabled: boolean) => (
    <ComposerPendingUserInputPanel
      pendingUserInputs={[prompt]}
      disabled={disabled}
      respondingRequestIds={[]}
      answers={{}}
      questionIndex={0}
      onToggleOption={onToggleOption}
      onSelectQuestionIndex={onSelectQuestionIndex}
      onAdvance={onAdvance}
      onDismiss={onDismiss}
    />
  );
  let renderer: ReactTestRenderer | undefined;
  const chooseOption = () => {
    const option = renderer!.root
      .findAllByType("button")
      .find((button) => button.props["data-pending-user-input-option"] === "Incremental");
    expect(option).toBeDefined();
    option!.props.onClick({ detail: 1 });
  };
  try {
    await act(async () => {
      renderer = create(panel(false));
    });
    await act(async () => chooseOption());
    expect(onToggleOption).toHaveBeenCalledWith("approach", "Incremental");
    expect(onSelectQuestionIndex).not.toHaveBeenCalled();

    // Revoke permission before the 150ms auto-advance fires.
    await act(async () => renderer!.update(panel(true)));
    await act(async () => {
      chooseOption();
      vi.advanceTimersByTime(500);
    });
    expect(onToggleOption).toHaveBeenCalledTimes(1);
    expect(onSelectQuestionIndex).not.toHaveBeenCalled();

    // Re-grant permission and select again; auto-advance now fires cleanly.
    await act(async () => renderer!.update(panel(false)));
    await act(async () => {
      chooseOption();
      vi.advanceTimersByTime(200);
    });
    expect(onToggleOption).toHaveBeenCalledTimes(2);
    expect(onSelectQuestionIndex).toHaveBeenCalledWith(1);
  } finally {
    await act(async () => renderer?.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
