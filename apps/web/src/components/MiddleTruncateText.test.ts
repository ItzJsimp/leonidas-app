import { describe, expect, it } from "vite-plus/test";

import { splitForMiddleTruncation } from "./MiddleTruncateText";

describe("splitForMiddleTruncation", () => {
  it("keeps the end of a file name visible", () => {
    expect(
      splitForMiddleTruncation("Q3 Board Deck: FINAL (revised) v12 [approved by legal].pdf"),
    ).toEqual(["Q3 Board Deck: FINAL (revised) v12 [approved b", "y legal].pdf"]);
  });

  it("keeps an email domain visible", () => {
    const parts = splitForMiddleTruncation(
      "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    );
    expect(parts?.[1]).toBe(".example.com");
    expect(parts?.join("")).toBe(
      "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    );
  });

  it("returns null for plain titles and short text", () => {
    expect(splitForMiddleTruncation("Fix flaky sidebar test")).toBeNull();
    expect(splitForMiddleTruncation("notes.md")).toBeNull();
  });

  it("never cuts an emoji in half", () => {
    const parts = splitForMiddleTruncation("👩🏽‍💻 Priya onboarding checklist final.docx");
    expect(parts?.join("")).toBe("👩🏽‍💻 Priya onboarding checklist final.docx");
    expect(parts?.[1]).toBe("t final.docx");
  });
});
