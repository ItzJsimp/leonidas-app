import { describe, expect, it } from "vite-plus/test";

import { usePendingUserInputDraftStore } from "./pendingUserInputDraftStore";

describe("pendingUserInputDraftStore", () => {
  it("keeps answers, question index, and additional context after the owning view is gone", () => {
    const { setAnswers, setQuestionIndexes, setAdditionalContexts } =
      usePendingUserInputDraftStore.getState();
    setAnswers((existing) => ({ ...existing, k: { q1: { selectedOptionValues: ["a"] } } }));
    setQuestionIndexes((existing) => ({ ...existing, k: 2 }));
    setAdditionalContexts((existing) => ({ ...existing, k: "Keep it brief." }));

    const state = usePendingUserInputDraftStore.getState();
    expect(state.answersByRequestKey.k?.q1?.selectedOptionValues).toEqual(["a"]);
    expect(state.questionIndexByRequestKey.k).toBe(2);
    expect(state.additionalContextByRequestKey.k).toBe("Keep it brief.");
  });

  it("does not notify when an updater returns the same object", () => {
    const before = usePendingUserInputDraftStore.getState();
    before.setAnswers((existing) => existing);
    before.setAdditionalContexts((existing) => existing);
    expect(usePendingUserInputDraftStore.getState()).toBe(before);
  });

  it("keeps only the newest 50 requests", () => {
    const { setQuestionIndexes, setAdditionalContexts } = usePendingUserInputDraftStore.getState();
    setQuestionIndexes(() =>
      Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`r${i}`, i])),
    );
    setQuestionIndexes((existing) => ({ ...existing }));
    const indexes = usePendingUserInputDraftStore.getState().questionIndexByRequestKey;
    expect(Object.keys(indexes)).toHaveLength(50);
    expect(indexes.r59).toBe(59);
    expect(indexes.r0).toBeUndefined();

    setAdditionalContexts(() =>
      Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`c${i}`, `note-${i}`])),
    );
    const contexts = usePendingUserInputDraftStore.getState().additionalContextByRequestKey;
    expect(Object.keys(contexts)).toHaveLength(50);
    expect(contexts.c59).toBe("note-59");
    expect(contexts.c0).toBeUndefined();
  });
});
