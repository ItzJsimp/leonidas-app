import { describe, expect, it } from "vite-plus/test";

import { dutyTrayTooltip } from "./dutyTray.ts";

describe("dutyTrayTooltip", () => {
  it("names the running and blocked counts", () => {
    expect(dutyTrayTooltip({ running: 2, blocked: 1, paused: false })).toBe(
      "Leonidas agents: 2 running, 1 blocked",
    );
  });

  it("says when every agent is paused", () => {
    expect(dutyTrayTooltip({ running: 0, blocked: 0, paused: true })).toMatch(
      /^Leonidas agents paused/,
    );
  });
});
