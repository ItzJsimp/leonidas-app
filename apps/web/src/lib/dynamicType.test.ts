import { describe, expect, it } from "vite-plus/test";

import { dynamicTypeScale } from "./dynamicType";

describe("dynamicTypeScale", () => {
  it("keeps the default iPhone size at 1", () => {
    expect(dynamicTypeScale(17)).toBe(1);
  });
  it("grows and shrinks with the setting", () => {
    expect(dynamicTypeScale(19)).toBeCloseTo(19 / 17);
    expect(dynamicTypeScale(16)).toBeCloseTo(16 / 17);
  });
  it("caps the accessibility sizes and ignores bad input", () => {
    expect(dynamicTypeScale(53)).toBe(1.3);
    expect(dynamicTypeScale(10)).toBe(0.88);
    expect(dynamicTypeScale(Number.NaN)).toBe(1);
  });
});
