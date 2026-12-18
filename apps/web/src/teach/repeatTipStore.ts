import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";
import { localDay } from "~/onboarding/guidance.logic";

import { answerQuestion, recordQuestion, type AskedQuestion } from "./repeatTip.logic";

/** The tip that waits in one chat. It is not saved: the question text stays in memory only. */
export interface PendingTip {
  readonly threadKey: string;
  readonly question: string;
  readonly words: readonly string[];
}

interface RepeatTipState {
  readonly questions: readonly AskedQuestion[];
  readonly pending: PendingTip | null;
  readonly asked: (threadKey: string, text: string, now?: Date) => void;
  /** Yes or "Not now": either way this question is done for good. */
  readonly answer: (words: readonly string[]) => void;
}

export const useRepeatTipStore = create<RepeatTipState>()(
  persist(
    (set) => ({
      questions: [],
      pending: null,
      asked: (threadKey, text, now = new Date()) =>
        set((state) => {
          const { questions, offer } = recordQuestion(state.questions, text, localDay(now));
          return {
            questions,
            pending: offer
              ? { threadKey, question: text.trim(), words: offer.words }
              : state.pending,
          };
        }),
      answer: (words) =>
        set((state) => ({ questions: answerQuestion(state.questions, words), pending: null })),
    }),
    {
      name: "leonidas:repeat-tip:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window === "undefined" ? undefined : window.localStorage),
      ),
      partialize: (state) => ({ questions: state.questions }),
    },
  ),
);
