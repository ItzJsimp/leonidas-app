import { describe, expect, it } from "vite-plus/test";

import { buildWordMatcher, findWords, rehypeWordHelp, wordMatcherFor } from "./wordHelp.logic";
import { WORDS } from "./words";

const ids = (text: string, level: "new" | "learning" | "pro" = "new") =>
  findWords(text, wordMatcherFor(level), new Set()).map((match) => match.entry.id);

describe("findWords", () => {
  it("finds forms, plurals and multi-word terms, longest first", () => {
    expect(ids("Add the API key, then check the APIs and two branches.")).toEqual([
      "api-key",
      "api",
      "branch",
    ]);
    expect(ids("The system prompt and a prompt.")).toEqual(["system-prompt", "prompt"]);
  });

  it("matches all-caps forms case-exactly", () => {
    expect(ids("A rag on the pr table.")).toEqual([]);
    expect(ids("Open a PR and use RAG.")).toEqual(["pull-request", "rag"]);
  });

  it("marks only the first use of each word", () => {
    expect(ids("A token, a token, many tokens.")).toEqual(["token"]);
  });

  it("skips words inside paths, file names and longer words", () => {
    expect(ids("Edit src/server/config.json and the monorepo.", "new")).toEqual(["monorepo"]);
    expect(ids("Use the subagent, not the sub-agent's agent.")).toEqual(["subagent", "agent"]);
  });

  it("shows a reader their level and every harder level", () => {
    const text = "The server sends a prompt with low latency.";
    expect(ids(text, "new")).toEqual(["server", "prompt", "latency"]);
    expect(ids(text, "learning")).toEqual(["prompt", "latency"]);
    expect(ids(text, "pro")).toEqual(["latency"]);
  });
});

describe("rehypeWordHelp", () => {
  it("wraps words in abbr and leaves code and links alone", () => {
    const tree = {
      type: "root",
      children: [
        {
          type: "element",
          tagName: "p",
          children: [
            { type: "element", tagName: "code", children: [{ type: "text", value: "token" }] },
            { type: "element", tagName: "a", children: [{ type: "text", value: "prompt" }] },
            { type: "text", value: "Each token counts." },
          ],
        },
      ],
    };
    rehypeWordHelp({ level: "learning" })(tree);
    const paragraph = tree.children[0]!.children;
    expect(paragraph.map((node) => node.tagName ?? node.type)).toEqual([
      "code",
      "a",
      "text",
      "abbr",
      "text",
    ]);
    expect(paragraph[3]).toMatchObject({ properties: { dataWordHelp: "token" } });
  });
});

describe("WORDS", () => {
  it("has unique ids and at least 50 entries", () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(WORDS.map((entry) => entry.id)).size).toBe(WORDS.length);
  });

  it("keeps each meaning short and free of other listed words", () => {
    const matcher = buildWordMatcher("new");
    for (const entry of WORDS) {
      expect(entry.plain.split(/\s+/).length, entry.id).toBeLessThanOrEqual(20);
      const others = findWords(entry.plain, matcher, new Set([entry.id])).map((m) => m.entry.id);
      expect(others, entry.id).toEqual([]);
    }
  });

  it("uses the term in its own example", () => {
    const matcher = buildWordMatcher("new");
    for (const entry of WORDS) {
      const found = findWords(entry.example, matcher, new Set()).map((m) => m.entry.id);
      expect(found, entry.id).toContain(entry.id);
    }
  });
});
