import type { HelpAskInput, HelpAskResult } from "@t3tools/contracts";

import { type FreeStep, makeFreeChat } from "../automations/freeChat.ts";

const LOCAL_MODELS_URL = "http://127.0.0.1:11434/v1/models";

/**
 * The first model on this PC that can answer. A "cloud" tag runs on a server, and an embedding
 * model cannot chat, so neither counts.
 */
async function localStep(fetcher: typeof fetch): Promise<FreeStep | null> {
  try {
    const response = await fetcher(LOCAL_MODELS_URL, { signal: AbortSignal.timeout(3_000) });
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: ReadonlyArray<{ id?: unknown }> };
    const model = body.data
      ?.map((entry) => entry.id)
      .find((id): id is string => typeof id === "string" && !/cloud|embed/i.test(id));
    return model ? { engine: "local", model, key: null } : null;
  } catch {
    return null;
  }
}

export function helpPrompt(input: HelpAskInput): string {
  return [
    "You answer one question about a page of the Leonidas app.",
    "Use the guide text. If it does not answer the question, say that in one sentence.",
    "Use short, plain sentences.",
    "",
    `Page: ${input.page}`,
    `Guide text:\n${input.guide}`,
    "",
    `Question: ${input.question}`,
  ].join("\n");
}

/** Every call goes through `makeFreeChat`, so the paid-use guard `isFreeStep` applies. */
export async function answerHelp(
  input: HelpAskInput,
  options: {
    readonly onlineSteps: ReadonlyArray<FreeStep>;
    readonly fetch?: typeof fetch;
    readonly calls?: FreeStep[];
  },
): Promise<HelpAskResult> {
  const fetcher = options.fetch ?? fetch;
  let steps = options.onlineSteps;
  if (input.mode === "local") {
    const step = await localStep(fetcher);
    steps = step ? [step] : [];
  }
  if (steps.length === 0) return { status: "not-set-up", answer: null };
  const reply = await makeFreeChat(steps, {
    fetch: fetcher,
    ...(options.calls ? { calls: options.calls } : {}),
  })(helpPrompt(input));
  return reply
    ? { status: "answered", answer: reply.text.trim() }
    : { status: "failed", answer: null };
}
