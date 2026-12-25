import { create } from "zustand";

const MAX_ANSWERS = 20;

/** A request the user answered from the Project chat, kept as one line under the chat. */
export interface HelperAnswer {
  readonly requestId: string;
  readonly threadId: string;
  readonly helper: string;
  readonly asked: string;
  readonly choice: string;
  /** The Project chat's turn at that time. The line leaves once the chat moves on. */
  readonly turn: string;
}

/** Memory only. The helper's own chat keeps the lasting record of each answer. */
export const useHelperAnswerStore = create<{
  readonly answers: ReadonlyArray<HelperAnswer>;
  readonly add: (answer: HelperAnswer) => void;
}>()((set) => ({
  answers: [],
  add: (answer) =>
    set(({ answers }) => ({
      answers: [...answers.filter((old) => old.requestId !== answer.requestId), answer].slice(
        -MAX_ANSWERS,
      ),
    })),
}));
