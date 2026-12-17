import { describe, expect, it } from "vite-plus/test";

import { findAnswer, guideText, pageGuide, suggestions } from "./help";
import { guideFor } from "./guides";

const automations = guideFor("automations");

describe("Help", () => {
  it("knows the page", () => {
    expect(pageGuide("/automations", false)?.id).toBe("automations");
    expect(pageGuide("/trading/risk", false)?.id).toBe("trading-risk");
    expect(pageGuide("/env/thread", true)?.id).toBe("chat");
    expect(pageGuide("/", false)?.id).toBe("chat");
    expect(pageGuide("/nowhere", false)).toBeUndefined();
  });

  it("suggests the page's own questions, else general ones", () => {
    expect(suggestions(automations).map((item) => item.question)).toContain("How do I make one?");
    expect(suggestions(guideFor("mail")).map((item) => item.question)).toEqual([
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
