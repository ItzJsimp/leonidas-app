import { describe, expect, it } from "vite-plus/test";
import { getSignInCountdown } from "./signInCountdown";

const now = Date.parse("2026-12-09T12:00:00Z");
const at = (ms: number) => new Date(now + ms).toISOString();

describe("getSignInCountdown", () => {
  it("counts whole days and stays neutral at 7 or more", () => {
    expect(getSignInCountdown(at(27.5 * 86_400_000), now)).toMatchObject({
      label: "27 days left",
      tone: "neutral",
    });
  });
  it("warns under 7 days", () => {
    expect(getSignInCountdown(at(3 * 86_400_000 + 1000), now)).toMatchObject({
      label: "3 days left",
      tone: "warning",
    });
  });
  it("shows hours under one day", () => {
    expect(getSignInCountdown(at(5 * 3_600_000), now)).toMatchObject({
      label: "5 h left",
      tone: "warning",
    });
  });
  it("reports signed out once expired", () => {
    const result = getSignInCountdown(at(-1000), now);
    expect(result?.tone).toBe("error");
    expect(result?.label.startsWith("Signed out")).toBe(true);
  });
  it("ignores a bad date", () => {
    expect(getSignInCountdown("nope", now)).toBeNull();
  });
});
