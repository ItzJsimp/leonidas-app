import { describe, expect, it } from "vite-plus/test";

import { PHONE_TABS, phoneActiveTab } from "./phoneTabs";

describe("phoneActiveTab", () => {
  it("lights the tab for the current page", () => {
    for (const tab of PHONE_TABS) expect(phoneActiveTab(tab.id)).toBe(tab.id);
  });
  it("lights More for a page with no tab of its own", () => {
    expect(phoneActiveTab("memory")).toBe("none");
    expect(phoneActiveTab(null)).toBe("none");
  });
});
