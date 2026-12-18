import { describe, expect, it } from "vite-plus/test";

import { findAnswer, freeAskInput, guideText, pageGuide, planPrompt, suggestions } from "./help";
import { GUIDES, guideFor } from "./guides";

const automations = guideFor("automations");

describe("Help", () => {
  it("knows the page", () => {
    expect(pageGuide("/automations", false)?.id).toBe("automations");
    expect(pageGuide("/trading/risk", false)?.id).toBe("trading-risk");
    expect(pageGuide("/env/thread", true)?.id).toBe("chat");
    expect(pageGuide("/", false)?.id).toBe("chat");
    expect(pageGuide("/nowhere", false)).toBeUndefined();
  });

  it("uses the Developer and Memory guides on their other pages", () => {
    expect(pageGuide("/git", false)?.id).toBe("developer");
    expect(pageGuide("/pull-requests/12", false)?.id).toBe("developer");
    expect(pageGuide("/brain", false)?.id).toBe("memory");
  });

  it("gives every main tab 3 or more Help questions and a pro move", () => {
    for (const entry of GUIDES.filter((item) => !item.id.startsWith("group-"))) {
      expect(entry.questions?.length ?? 0, entry.id).toBeGreaterThanOrEqual(3);
      expect(entry.moves.length, entry.id).toBeGreaterThanOrEqual(1);
      for (const item of entry.questions ?? []) {
        expect(item.answer.length, `${entry.id}: ${item.question}`).toBeGreaterThan(0);
      }
    }
  });

  it("suggests the page's own questions, else general ones", () => {
    expect(suggestions(automations).map((item) => item.question)).toContain("How do I make one?");
    expect(suggestions(guideFor("group-work")).map((item) => item.question)).toEqual([
      "What is this page for?",
      "What is a good tip?",
      "What can I ask here?",
    ]);
    expect(suggestions(undefined)).toHaveLength(1);
  });

  it("finds a ready answer for a typed question", () => {
    expect(findAnswer("how do i make one", automations)?.target).toBe(
      '[data-guide="automations-new"]',
    );
    expect(findAnswer("What's this page for?", automations)?.question).toBe(
      "What is this page for?",
    );
    expect(findAnswer("what is memory?", automations)?.answer).toContain("remembers");
  });

  it("has no ready answer for another question", () => {
    expect(findAnswer("Why did my morning job fail?", automations)).toBeNull();
    expect(findAnswer("How do I delete memory?", automations)).toBeNull();
    expect(findAnswer("?", automations)).toBeNull();
  });

  it("builds the guide text from the records only", () => {
    expect(guideText(automations)).toContain("Press New.");
    expect(guideText(undefined)).toBe("");
  });
});

describe("Help sends the page the user is on", () => {
  const page = pageGuide("/automations", false);
  it("sends the page name and its guide text in both free modes", () => {
    for (const mode of ["online", "local"] as const) {
      const sent = freeAskInput(mode, "How do I make one?", "Automations", page, "Leonidas");
      expect(sent).toMatchObject({ mode, page: "Automations", question: "How do I make one?" });
      expect(sent.guide).toContain("Jobs Leonidas does by itself");
    }
  });
  it("sends the page name and its guide text in My AI plan", () => {
    const prompt = planPrompt("How do I make one?", "Automations", page, "Leonidas");
    expect(prompt).toContain("Page: Automations");
    expect(prompt).toContain("Jobs Leonidas does by itself");
    expect(prompt).toContain("Question: How do I make one?");
  });
});
