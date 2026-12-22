import { describe, expect, it } from "vite-plus/test";

import type { FreeStep } from "../automations/freeChat.ts";
import { answerWords, wordsPrompt } from "./wordsAnswer.ts";

const input = { kind: "scan", level: "learning", term: "", text: "Use a vector store." } as const;
const reply = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: '{"words":[]}' } }] }));
const noLocal = () => new Response("", { status: 404 });

describe("answerWords", () => {
  it("never sends an automatic scan to an online step", async () => {
    const calls: FreeStep[] = [];
    const result = await answerWords(input, {
      onlineSteps: [{ engine: "groq", model: "m", key: "k" }],
      fetch: async (url) => (String(url).endsWith("/models") ? noLocal() : reply()),
      calls,
    });
    expect(calls).toEqual([]);
    expect(result.status).toBe("not-set-up");
  });

  it("asks a local model first, then the free online steps, for a word the reader opened", async () => {
    const calls: FreeStep[] = [];
    await answerWords(
      { ...input, kind: "explain", term: "vector store" },
      {
        onlineSteps: [{ engine: "groq", model: "m", key: "k" }],
        fetch: async (url) =>
          String(url).endsWith("/models")
            ? new Response(JSON.stringify({ data: [{ id: "gemma" }] }))
            : new Response("", { status: 500 }),
        calls,
      },
    );
    expect(calls.map((step) => step.engine)).toEqual(["local", "groq"]);
  });

  it("says it is not set up, and asks no model, with no local or free step", async () => {
    let chats = 0;
    const result = await answerWords(input, {
      onlineSteps: [],
      fetch: async (url) => {
        if (String(url).endsWith("/models")) return noLocal();
        chats += 1;
        return reply();
      },
    });
    expect(result.status).toBe("not-set-up");
    expect(chats).toBe(0);
  });

  it("puts the term in explain and more prompts, and the reply in every prompt", () => {
    for (const kind of ["scan", "explain", "more"] as const) {
      const prompt = wordsPrompt({ ...input, kind, term: "vector store" });
      expect(prompt).toContain("Use a vector store.");
      if (kind !== "scan") expect(prompt).toContain('"vector store"');
    }
  });
});
