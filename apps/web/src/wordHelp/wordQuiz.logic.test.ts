import { describe, expect, it } from "vite-plus/test";

import { nextQuizWord, quizChoices } from "./wordQuiz.logic";
import { WORDS } from "./words";

describe("nextQuizWord", () => {
  const practice = {
    token: { streak: 2, seenAt: 1 },
    prompt: { streak: 0, seenAt: 5 },
    agent: { streak: 0, seenAt: 3 },
  };

  it("asks the lowest streak first, then the oldest", () => {
    expect(nextQuizWord(practice, [])).toBe("agent");
  });

  it("skips known words and the word just asked", () => {
    expect(nextQuizWord(practice, ["agent"])).toBe("prompt");
    expect(nextQuizWord(practice, [], "agent")).toBe("prompt");
  });

  it("asks the last word again, and nothing when all are known", () => {
    expect(nextQuizWord({ token: { streak: 1, seenAt: 1 } }, [], "token")).toBe("token");
    expect(nextQuizWord(practice, ["token", "prompt", "agent"])).toBeNull();
    expect(nextQuizWord({}, [])).toBeNull();
  });
});

describe("quizChoices", () => {
  it("gives four different meanings with the answer among them, from the same level", () => {
    const answer = WORDS.find((entry) => entry.id === "token")!;
    for (let run = 0; run < 20; run++) {
      const choices = quizChoices(answer, WORDS);
      expect(choices).toHaveLength(4);
      expect(new Set(choices.map((entry) => entry.id)).size).toBe(4);
      expect(choices).toContain(answer);
      expect(choices.every((entry) => entry.level === answer.level)).toBe(true);
    }
  });

  it("fills from other levels when one level is short", () => {
    const words = WORDS.slice(0, 2).map((entry) => ({ ...entry, level: "pro" as const }));
    const answer = words[0]!;
    const choices = quizChoices(answer, [...words, ...WORDS.slice(2, 10)]);
    expect(choices).toHaveLength(4);
    expect(choices).toContain(answer);
  });
});
