import { expect, it } from "vite-plus/test";

import { costText, helpersShare } from "./helperCost.logic";

it("never shows an unknown or tiny cost as zero, and marks a part as a part", () => {
  expect(costText(undefined)).toBeNull();
  expect(costText({ usd: null, partial: false })).toBeNull();
  expect(costText({ usd: null, partial: true })).toBe("cost unknown");
  expect(costText({ usd: 0.001, partial: false })).toBe("under $0.01");
  expect(costText({ usd: 0.001, partial: true })).toBe("cost unknown");
  expect(costText({ usd: 1.237, partial: false })).toBe("about $1.24");
  expect(costText({ usd: 1.237, partial: true })).toBe("at least $1.24");
});

it("gives the helpers what the chat did not spend itself", () => {
  const own = { usd: 0.5, partial: false };
  expect(helpersShare({ usd: 2, partial: true }, own)).toEqual({ usd: 1.5, partial: true });
  expect(helpersShare({ usd: null, partial: false }, { usd: null, partial: false }).usd).toBeNull();
});
