import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";
import { localDay } from "~/onboarding/guidance.logic";

import {
  answerQuestion,
  filesKey,
  messageKey,
  messageSeen,
  recordQuestion,
  recordRepeat,
  startKey,
  tipKey,
  type AskedQuestion,
} from "./repeatTip.logic";

/** The tip that waits in one chat. It is not saved: the question text stays in memory only. */
export interface PendingTip {
  readonly threadKey: string;
  readonly question: string;
  readonly words: readonly string[];
}

interface RepeatTipState {
  readonly questions: readonly AskedQuestion[];
  /** Keys of the tips answered on any device. The question words are not kept, only a short key. */
  readonly answeredKeys: readonly string[];
  readonly pending: PendingTip | null;
  /** One send in a chat. Files sent with it count for the files tip, and only for that tip. */
  readonly asked: (
    threadKey: string,
    text: string,
    now?: Date,
    files?: ReadonlyArray<{ name: string; sizeBytes: number }>,
  ) => void;
  /** Yes or "Not now": either way this question is done for good. */
  readonly answer: (words: readonly string[]) => void;
}

export const useRepeatTipStore = create<RepeatTipState>()(
  persist(
    (set) => ({
      questions: [],
      answeredKeys: [],
      pending: null,
      asked: (threadKey, text, now = new Date(), files = []) =>
        set((state) => {
          const fileSet = filesKey(files);
          const message = messageKey(text);
          const task = startKey(text);
          const recorded =
            fileSet !== null
              ? recordRepeat(state.questions, "files", fileSet)
              : message !== null
                ? recordRepeat(state.questions, "message", message)
                : recordQuestion(state.questions, text, localDay(now));
          // A new message with a known start is one more task by hand. A repeated message is not.
          const byHand =
            fileSet === null &&
            message !== null &&
            task !== null &&
            !messageSeen(state.questions, message)
              ? recordRepeat(recorded.questions, "start", task)
              : null;
          const questions = byHand?.questions ?? recorded.questions;
          const offer = recorded.offer ?? byHand?.offer ?? null;
          return {
            questions,
            pending:
              offer && !state.answeredKeys.includes(tipKey(offer.words))
                ? { threadKey, question: text.trim(), words: offer.words }
                : state.pending,
          };
        }),
      answer: (words) =>
        set((state) => ({
          questions: answerQuestion(state.questions, words),
          answeredKeys: [...new Set([...state.answeredKeys, tipKey(words)])],
          pending: null,
        })),
    }),
    {
      name: "leonidas:repeat-tip:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window === "undefined" ? undefined : window.localStorage),
      ),
      partialize: (state) => ({
        questions: state.questions,
        answeredKeys: state.answeredKeys,
      }),
    },
  ),
);
