import { describe, expect, it } from "@effect/vitest";

import { formatMailWhen, senderLabel } from "./mail.logic";

const now = new Date(2026, 11, 4, 15, 0).getTime();

describe("formatMailWhen", () => {
  it("shows the time for mail from today", () => {
    expect(formatMailWhen(new Date(2026, 11, 4, 9, 2).toISOString(), now)).toMatch(/9:02/);
  });
  it("shows a short weekday inside a week", () => {
    expect(formatMailWhen(new Date(2026, 11, 2, 9, 2).toISOString(), now)).toBe("Wed");
  });
  it("shows the date after a week", () => {
    expect(formatMailWhen(new Date(2026, 10, 20, 9, 2).toISOString(), now)).toBe("Nov 20");
  });
  it("returns nothing for a bad date", () => {
    expect(formatMailWhen("nope", now)).toBe("");
  });
});

describe("senderLabel", () => {
  it("falls back to the address", () => {
    expect(senderLabel("  ", "a@b.test")).toBe("a@b.test");
    expect(senderLabel("Sam", "a@b.test")).toBe("Sam");
  });
});
