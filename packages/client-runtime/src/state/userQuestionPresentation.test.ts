import { describe, expect, it } from "vite-plus/test";
import { deriveUserQuestionPresentation } from "./userQuestionPresentation.ts";

describe("question card presentation", () => {
  it("moves a Markdown interview into its choices without changing answer values", () => {
    const result = deriveUserQuestionPresentation({
      question:
        "❓ **Q6 — Prerequisites:** Which starting condition? - **A) Existing account:** Recruit existing subscribers. _(Wins when: fastest setup.)_ - **B) Guided signup:** Guide account creation. _(Wins when: beginners.)_ ➡️ **Recommended: A** — Lower setup burden. **What flips it:** Most users need accounts.",
      options: [
        {
          label: "A — Existing account (Recommended)",
          description: "A — Existing account (Recommended)",
          value: "exact-a",
        },
        { label: "B — Guided signup", description: "B — Guided signup" },
      ],
    });
    expect(result.question).toBe("Q6 — Prerequisites: Which starting condition?");
    expect(result.options[0]).toMatchObject({
      label: "Existing account",
      letter: "A",
      recommended: true,
      value: "exact-a",
    });
    expect(result.options[0]?.description).toContain(
      "Recruit existing subscribers. (Wins when: fastest setup.)",
    );
    expect(result.options[0]?.description).toContain("Lower setup burden.");
    expect(result.options[1]).toMatchObject({
      label: "Guided signup",
      letter: "B",
      recommended: false,
      value: "B — Guided signup",
      description: "Guide account creation. (Wins when: beginners.)",
    });
  });

  it("preserves structured descriptions and exact provider labels as answer values", () => {
    const result = deriveUserQuestionPresentation({
      question: "Choose a path",
      options: [
        {
          label: "Native (Recommended)",
          description: "Why: smaller. Flips if: custom requirements.",
        },
        { label: "Custom", description: "Custom", value: "  id  " },
      ],
    });
    expect(result.question).toBe("Choose a path");
    expect(result.options[0]).toMatchObject({
      label: "Native",
      value: "Native (Recommended)",
      recommended: true,
      description: "Why: smaller. Flips if: custom requirements.",
    });
    expect(result.options[1]?.value).toBe("  id  ");
  });

  it.each([
    "Mention A) first: then B) next: in prose",
    "Question - **A) One:** explanation - **C) Three:** explanation",
    "Question - **A) One:** explanation",
  ])("leaves ambiguous or incomplete option blocks intact: %s", (question) => {
    expect(
      deriveUserQuestionPresentation({
        question,
        options: [
          { label: "One", description: "One" },
          { label: "Two", description: "Two" },
        ],
      }).question,
    ).toBe(question);
  });

  it("handles empty options and CRLF interview blocks", () => {
    expect(deriveUserQuestionPresentation({ question: "Free text", options: [] }).options).toEqual(
      [],
    );
    const result = deriveUserQuestionPresentation({
      question: "Choose\r\n- **A)** **One**: First\r\n- **B)** **Two**: Second",
      options: [
        { label: "One", description: "One" },
        { label: "Two", description: "Two" },
      ],
    });
    expect(result.question).toBe("Choose");
    expect(result.options.map((option) => option.description)).toEqual(["First", "Second"]);
  });

  it("keeps labels readable when a recommendation marker is the entire answer", () => {
    const result = deriveUserQuestionPresentation({
      question: "Choose",
      options: [
        { label: "(Recommended)", description: "(Recommended)" },
        { label: "Recommended reading", description: "Recommended reading" },
        { label: "Ship (recommended) ", description: "Ship (recommended) " },
      ],
    });
    expect(result.options.map(({ label, recommended }) => ({ label, recommended }))).toEqual([
      { label: "(Recommended)", recommended: false },
      { label: "Recommended reading", recommended: false },
      { label: "Ship", recommended: true },
    ]);
  });
});

describe("option markers and reasoning", () => {
  const present = (options: ReadonlyArray<{ label: string; description: string }>) =>
    deriveUserQuestionPresentation({ question: "Choose", options }).options;

  it.each([
    ["A: Row (Recommended)", "B: Menu"],
    ["1. Row (Recommended)", "2. Menu"],
    ["1) Row (Recommended)", "2) Menu"],
  ])("removes markers that match the position of every option: %s", (first, second) => {
    const options = present([
      { label: first, description: "" },
      { label: second, description: "" },
    ]);
    expect(options.map(({ label, letter }) => [letter, label])).toEqual([
      ["A", "Row"],
      ["B", "Menu"],
    ]);
  });

  it("keeps a label that only looks like it has a marker", () => {
    const options = present([
      { label: "A: drive", description: "" },
      { label: "Network folder", description: "" },
      { label: "3.5 inch disk", description: "" },
    ]);
    expect(options.map((option) => option.label)).toEqual([
      "A: drive",
      "Network folder",
      "3.5 inch disk",
    ]);
  });

  it.each([
    [
      "Why: it is fast. Wins when: speed matters.",
      [
        { label: "Why", text: "it is fast." },
        { label: "Wins when", text: "speed matters." },
      ],
    ],
    [
      "One less step. Wins when: you hurry.",
      [
        { label: null, text: "One less step." },
        { label: "Wins when", text: "you hurry." },
      ],
    ],
    [
      "Why: it is safe. Flips if: you hurry.",
      [
        { label: "Why", text: "it is safe." },
        { label: "Flips if", text: "you hurry." },
      ],
    ],
    ["This explains why: it works", [{ label: null, text: "This explains why: it works" }]],
    ["Uses v1.Why: not split", [{ label: null, text: "Uses v1.Why: not split" }]],
    ["Why:", [{ label: null, text: "Why:" }]],
    ["", []],
  ])("splits the reasoning into lines: %s", (description, reasons) => {
    expect(present([{ label: "One", description }])[0]?.reasons).toEqual(reasons);
  });
});
