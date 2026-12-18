import { describe, expect, it } from "vite-plus/test";

import { RAIL_GROUP_LABELS, railItems } from "../components/twoState/railItems";
import {
  GUIDES,
  fillAi,
  guideFor,
  guideName,
  parseAiName,
  resolveAiName,
  tabTooltip,
} from "./guides";

const allTabs = [
  ...railItems({ business: true, builder: true, scribe: true }).main,
  ...railItems({ business: true, builder: true, scribe: true }).bottom,
  ...railItems({ business: false, builder: false, scribe: false, trading: true }).main,
];

describe("guide records", () => {
  it("has a unique id per record", () => {
    const ids = GUIDES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("covers every main tab and every group heading", () => {
    for (const tab of allTabs) expect(guideFor(tab.id), tab.id).toBeDefined();
    for (const group of Object.keys(RAIL_GROUP_LABELS)) {
      expect(guideFor(`group-${group}`), group).toBeDefined();
    }
  });

  it("gives each record a line and 1 to 3 pro moves, or an explanation on a heading", () => {
    for (const entry of GUIDES) {
      expect(entry.line.length, entry.id).toBeGreaterThan(0);
      const heading = entry.id.startsWith("group-") && entry.about !== undefined;
      expect(entry.moves.length, entry.id).toBeGreaterThanOrEqual(heading ? 0 : 1);
      expect(entry.moves.length, entry.id).toBeLessThanOrEqual(3);
    }
  });

  it("holds no em dash", () => {
    expect(JSON.stringify(GUIDES)).not.toContain("\u2014");
  });

  it("requires help questions and a picture for Automations", () => {
    const entry = guideFor("automations");
    expect(entry?.questions?.length).toBeGreaterThanOrEqual(3);
    expect(entry?.picture?.length).toBeGreaterThan(0);
  });

  it("keeps each tab's page equal to its rail target", () => {
    for (const tab of allTabs) expect(guideFor(tab.id)?.page, tab.id).toBe(tab.to);
  });
});

describe("guide text helpers", () => {
  it("fills the AI name, or says Leonidas", () => {
    expect(fillAi("Talk with {ai}.", "Atlas")).toBe("Talk with Atlas.");
    expect(fillAi("Talk with {ai}.", null)).toBe("Talk with Leonidas.");
  });

  it("names the Brain heading after the AI, or AI Brain", () => {
    const brain = guideFor("group-brain")!;
    expect(guideName(brain, "Atlas")).toBe("Atlas's Brain");
    expect(guideName(brain, null)).toBe("AI Brain");
    expect(guideName(brain, "  ")).toBe("AI Brain");
  });

  it("reads the AI name from the identity file", () => {
    expect(parseAiName("# Me\nYour AI is called Atlas.\n")).toBe("Atlas");
    expect(parseAiName("nothing here")).toBeNull();
  });

  it("uses the workspace name when an older AIOS has no name line", () => {
    expect(resolveAiName("Your AI is called Atlas.", "My folder")).toBe("Atlas");
    expect(resolveAiName("# Older identity file", "Nova")).toBe("Nova");
    expect(resolveAiName("", " ")).toBeNull();
    expect(resolveAiName("", null)).toBeNull();
  });

  it("builds the old tooltip shape", () => {
    expect(tabTooltip("Mail", "Read and sort your email.")).toBe("Mail: read and sort your email");
  });
});
