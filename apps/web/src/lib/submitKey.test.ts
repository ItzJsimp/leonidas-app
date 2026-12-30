import { describe, expect, it } from "vite-plus/test";

import { isSubmitEnter } from "./submitKey";

const key = (over: object) =>
  isSubmitEnter({
    key: "Enter",
    shiftKey: false,
    keyCode: 13,
    nativeEvent: { isComposing: false },
    ...over,
  } as never);

describe("isSubmitEnter", () => {
  it("submits on Enter only, and never while an IME word is open", () => {
    expect(key({})).toBe(true);
    expect(key({ shiftKey: true })).toBe(false);
    expect(key({ key: "a" })).toBe(false);
    expect(key({ nativeEvent: { isComposing: true } })).toBe(false);
    // Safari ends the composition first and marks the key with 229.
    expect(key({ keyCode: 229 })).toBe(false);
  });
});
