import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";
import { localDay } from "~/onboarding/guidance.logic";

import {
  answerQuestion,
  filesKey,
  messageKey,
  recordFiles,
  recordMessage,
  recordQuestion,
  recordTask,
  taskWords,
  tipKey,
  type AskedQuestion,
  type RecordedQuestion,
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
  /**
   * One send in a chat. Files sent with it count for the files tip, and only for that tip. Only a
   * message that starts a chat can be a task: later ones steer the work.
   */
  readonly asked: (
    threadKey: string,
    text: string,
    now?: Date,
    files?: ReadonlyArray<{ name: string; sizeBytes: number }>,
    startsChat?: boolean,
  ) => void;
  /** Yes or "Not now": either way this question is done for good. */
  readonly answer: (words: readonly string[]) => void;
}

function record(
  questions: readonly AskedQuestion[],
  text: string,
  day: string,
  files: ReadonlyArray<{ name: string; sizeBytes: number }>,
  startsChat: boolean,
): RecordedQuestion {
  const fileSet = filesKey(files);
  if (fileSet !== null) return recordFiles(questions, fileSet);
  const task = startsChat ? taskWords(text) : null;
  if (task !== null) return recordTask(questions, task, day);
  const message = messageKey(text);
  return message !== null
    ? recordMessage(questions, message, day)
    : recordQuestion(questions, text, day);
}

export const useRepeatTipStore = create<RepeatTipState>()(
  persist(
    (set) => ({
      questions: [],
      answeredKeys: [],
      pending: null,
      asked: (threadKey, text, now = new Date(), files = [], startsChat = false) =>
        set((state) => {
          const { questions, offer } = record(
            state.questions,
            text,
            localDay(now),
            files,
            startsChat,
          );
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
      version: 1,
      // Version 0 counted tasks by their first 3 words. Those counts say nothing about a routine.
      migrate: (saved) => {
        const old = saved as Pick<RepeatTipState, "questions" | "answeredKeys">;
        return {
          ...old,
          questions: old.questions.filter(
            (entry) => entry.words[0] !== "start" || entry.count === undefined,
          ),
        };
      },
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
