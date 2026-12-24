import { describe, expect, it } from "vite-plus/test";

import {
  briefWithOriginalWords,
  helperWrites,
  missingBriefParts,
} from "./projectChatDelegation.ts";

describe("project chat delegation", () => {
  it("names the brief lines that are missing", () => {
    expect(missingBriefParts("fix the typo")).toEqual(["Goal", "Context", "Limits", "Done when"]);
    expect(
      missingBriefParts("**Goal**: a\n- Context: b\n## Limits: c\nDone when: the test passes"),
    ).toEqual([]);
  });

  it("keeps the user's words under the brief", () => {
    expect(briefWithOriginalWords("Goal: x", "line one\nline two")).toContain(
      "> line one\n> line two",
    );
    expect(briefWithOriginalWords("Goal: x", undefined)).toBe("Goal: x");
  });

  it("treats a helper as a writer unless it is told to read", () => {
    expect(helperWrites(undefined, undefined)).toBe(true);
    expect(helperWrites("implementation", ["Read", "Edit"])).toBe(true);
    expect(helperWrites("review", undefined)).toBe(false);
    expect(helperWrites(undefined, ["Read", "Grep"])).toBe(false);
    expect(helperWrites(undefined, [])).toBe(false);
  });
});
