import { RuntimeRequestId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";

import "~/index.css";

import type { PendingUserInput } from "../../session-logic";
import { render } from "../../../test/render";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";

const question = (id: string) => ({
  id,
  header: id,
  question: `Pick one for ${id}`,
  options: [{ label: "One", description: "The first" }],
  multiSelect: false,
});
const prompt: PendingUserInput = {
  requestId: RuntimeRequestId.make("motion"),
  createdAt: "2026-12-24T00:00:00.000Z",
  dismissible: false,
  responseCapability: "live",
  questions: [question("first"), question("second")],
};

function Panel({ index }: { readonly index: number }) {
  return (
    <ComposerPendingUserInputPanel
      pendingUserInputs={[prompt]}
      respondingRequestIds={[]}
      answers={{}}
      questionIndex={index}
      onToggleOption={vi.fn()}
      onChangeCustomAnswer={vi.fn()}
      onChangeAdditionalContext={vi.fn()}
      onSelectQuestionIndex={vi.fn()}
      onSkipQuestion={vi.fn()}
      onSubmit={vi.fn()}
      onAdvance={vi.fn()}
      onDismiss={vi.fn()}
    />
  );
}

it("eases in when a question arrives and stays still on the next question", async () => {
  await using screen = await render(<Panel index={0} />);
  const card = document.querySelector<HTMLElement>("[data-pending-user-input-card]")!;
  const entrance = card.getAnimations();
  expect(entrance.length).toBeGreaterThan(0);
  await Promise.all(entrance.map((animation) => animation.finished));
  await screen.rerender(<Panel index={1} />);
  expect(document.body.textContent).toContain("Pick one for second");
  expect(document.querySelector("[data-pending-user-input-card]")).toBe(card);
  expect(card.getAnimations()).toHaveLength(0);
});
