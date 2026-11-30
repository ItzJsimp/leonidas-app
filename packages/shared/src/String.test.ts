import { describe, expect, it } from "@effect/vitest";

import { seedTitle } from "./String.ts";

describe("seedTitle", () => {
  it("keeps a short message whole", () => {
    expect(seedTitle("  Fix the login bug  ")).toBe("Fix the login bug");
  });

  it("cuts at 6 whole words and marks the cut", () => {
    expect(seedTitle("Okay, I want to build a new feature or idea into Leonidas")).toBe(
      "Okay, I want to build a…",
    );
  });

  it("drops trailing words until 40 characters fit", () => {
    expect(seedTitle("Reconfigure authentication middleware sessions everywhere")).toBe(
      "Reconfigure authentication middleware…",
    );
  });

  it("cuts one very long word, such as a link, at 40 characters", () => {
    expect(seedTitle(`https://example.com/${"a".repeat(80)}`)).toBe(
      "https://example.com/aaaaaaaaaaaaaaaaaaaa…",
    );
  });
});
