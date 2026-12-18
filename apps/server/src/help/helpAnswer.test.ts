import { describe, expect, it } from "vite-plus/test";

import { type FreeStep, isFreeStep } from "../automations/freeChat.ts";
import { answerHelp } from "./helpAnswer.ts";

const input = {
  mode: "online",
  question: "Can it send mail?",
  page: "Mail",
  guide: "Read and sort your email.",
} as const;

const reply = () => new Response(JSON.stringify({ choices: [{ message: { content: " Yes. " } }] }));

describe("answerHelp", () => {
  it("calls only free steps, and skips a paid one", async () => {
    const calls: FreeStep[] = [];
    const result = await answerHelp(input, {
      onlineSteps: [
        { engine: "openrouter", model: "anthropic/claude-opus-5-5", key: "k" },
        { engine: "openrouter", model: "openrouter/free", key: "k" },
      ],
      fetch: async () => reply(),
      calls,
    });
    expect(result).toEqual({ status: "answered", answer: "Yes." });
    expect(calls.map((step) => step.model)).toEqual(["openrouter/free"]);
    expect(calls.every(isFreeStep)).toBe(true);
  });

  it("says it is not set up, and calls nothing, with no free step", async () => {
    let asked = 0;
    const result = await answerHelp(input, {
      onlineSteps: [],
      fetch: async () => {
        asked += 1;
        return reply();
      },
    });
    expect(result.status).toBe("not-set-up");
    expect(asked).toBe(0);
  });

  it("uses an installed local model, never a cloud or embedding one", async () => {
    const calls: FreeStep[] = [];
    const result = await answerHelp(
      { ...input, mode: "local" },
      {
        onlineSteps: [{ engine: "groq", model: "m", key: "k" }],
        fetch: async (url) =>
          String(url).endsWith("/models")
            ? new Response(
                JSON.stringify({
                  data: [{ id: "gpt-oss:120b-cloud" }, { id: "nomic-embed-text" }, { id: "gemma" }],
                }),
              )
            : reply(),
        calls,
      },
    );
    expect(result.status).toBe("answered");
    expect(calls).toEqual([{ engine: "local", model: "gemma", key: null }]);
  });

  it("says the local AI is not set up when Ollama does not answer", async () => {
    const result = await answerHelp(
      { ...input, mode: "local" },
      {
        onlineSteps: [],
        fetch: async () => {
          throw new Error("refused");
        },
      },
    );
    expect(result.status).toBe("not-set-up");
  });
});
