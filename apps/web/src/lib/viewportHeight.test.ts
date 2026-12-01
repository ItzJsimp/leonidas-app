import { describe, expect, it } from "vite-plus/test";

import { keyboardAppHeight } from "./viewportHeight";

describe("keyboardAppHeight", () => {
  it("is null when the visual viewport fills the page", () => {
    expect(keyboardAppHeight(844, 844)).toBeNull();
    expect(keyboardAppHeight(844, 843.5)).toBeNull();
  });
  it("returns the visible height when the keyboard hides part of the page", () => {
    expect(keyboardAppHeight(844, 508.4)).toBe(508);
  });
});
