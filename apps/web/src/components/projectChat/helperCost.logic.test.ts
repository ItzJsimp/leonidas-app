import { expect, it } from "vite-plus/test";

import { costText } from "./helperCost.logic";

it("never shows an unknown or tiny cost as zero, and marks a part as a part", () => {
  expect(costText(undefined)).toBeNull();
  expect(costText({ usd: null, partial: false })).toBeNull();
  expect(costText({ usd: null, partial: true })).toBe("cost unknown");
  expect(costText({ usd: 0.001, partial: false })).toBe("under $0.01");
  expect(costText({ usd: 0.001, partial: true })).toBe("cost unknown");
  expect(costText({ usd: 1.237, partial: false })).toBe("about $1.24");
  expect(costText({ usd: 1.237, partial: true })).toBe("at least $1.24");
});
