import type { HelpAskResult, WordsAskInput } from "@t3tools/contracts";

import { type FreeStep, makeFreeChat } from "../automations/freeChat.ts";
import { localStep } from "./helpAnswer.ts";

const READER: Record<WordsAskInput["level"], string> = {
  new: "a reader who is new to computers",
  learning: "a reader who is learning AI basics",
  pro: "a skilled reader who wants only advanced terms",
};

const ENTRY_RULES = [
  "For each word give: term (as written in the text), plain (one sentence, 25 words or fewer,",
  "simple words only), example (one short sentence that uses the term).",
  'Answer with JSON only: {"words":[{"term":"...","plain":"...","example":"..."}]}',
];

export function wordsPrompt(input: WordsAskInput): string {
  const reader = READER[input.level];
  if (input.kind === "scan")
    return [
      `Find up to 5 hard technical words or short phrases in this AI reply that ${reader} may not know.`,
      "Skip everyday words, names of people, and anything inside code.",
      ...ENTRY_RULES,
      'If none, answer {"words":[]}.',
      "",
      `Reply:\n${input.text}`,
    ].join("\n");
  if (input.kind === "explain")
    return [
      `Explain "${input.term}" as it is used in this AI reply, for ${reader}.`,
      ...ENTRY_RULES,
      "Give exactly one word.",
      "",
      `Reply:\n${input.text}`,
    ].join("\n");
  return [
    `Tell ${reader} more about "${input.term}" as it is used in this AI reply.`,
    "Answer in 3 to 5 short, plain sentences: what it is, why it matters, and one tip for using it.",
    "Plain text only, no lists or headings.",
    "",
    `Reply:\n${input.text}`,
  ].join("\n");
}

/** A reader waits for this answer, so a slow model gives way to the next one. */
const READER_TIMEOUT_MS = 30_000;

/**
 * A local model goes first, then the free online steps. `makeFreeChat` refuses any paid step.
 * A scan runs on its own for each new reply, so it never leaves this PC.
 */
export async function answerWords(
  input: WordsAskInput,
  options: {
    readonly onlineSteps: ReadonlyArray<FreeStep>;
    readonly fetch?: typeof fetch;
    readonly calls?: FreeStep[];
  },
): Promise<HelpAskResult> {
  const fetcher = options.fetch ?? fetch;
  const local = await localStep(fetcher);
  const onlineSteps = input.kind === "scan" ? [] : options.onlineSteps;
  const steps = local ? [local, ...onlineSteps] : onlineSteps;
  if (steps.length === 0) return { status: "not-set-up", answer: null };
  const reply = await makeFreeChat(steps, {
    fetch: fetcher,
    ...(input.kind === "scan" ? {} : { timeoutMs: READER_TIMEOUT_MS }),
    ...(options.calls ? { calls: options.calls } : {}),
  })(wordsPrompt(input));
  return reply
    ? { status: "answered", answer: reply.text.trim() }
    : { status: "failed", answer: null };
}
