import { describe, expect, it } from "vite-plus/test";

import { browserOpenBlock, MAX_BROWSER_TABS_PER_THREAD } from "./browserOpenGuard";

const open = { inFlight: false, canOperatePreview: true, openTabCount: 0 };

describe("browserOpenBlock", () => {
  it("allows an open when nothing blocks it", () => {
    expect(browserOpenBlock(open)).toBeNull();
    expect(browserOpenBlock({ ...open, openTabCount: MAX_BROWSER_TABS_PER_THREAD - 1 })).toBeNull();
  });

  it("ignores a second click while one open is running", () => {
    expect(browserOpenBlock({ ...open, inFlight: true })).toBe("busy");
  });

  it("names the missing permission instead of failing silently", () => {
    expect(browserOpenBlock({ ...open, canOperatePreview: false })).toBe("not-allowed");
  });

  it("refuses the tab after the limit", () => {
    expect(browserOpenBlock({ ...open, openTabCount: MAX_BROWSER_TABS_PER_THREAD })).toBe("limit");
  });

  it("reports busy before the other reasons", () => {
    expect(browserOpenBlock({ inFlight: true, canOperatePreview: false, openTabCount: 99 })).toBe(
      "busy",
    );
  });
});
