import { describe, expect, it } from "vite-plus/test";

import { serverUnreachableWarningPhase } from "./ServerUnreachableBanner.logic";

describe("serverUnreachableWarningPhase", () => {
  it("warns while the server does not answer", () => {
    expect(serverUnreachableWarningPhase("reconnecting")).toBe("reconnecting");
    expect(serverUnreachableWarningPhase("connecting")).toBe("connecting");
  });

  it("stays quiet when connected, switched off, blocked or with no local server", () => {
    for (const phase of [
      "connected",
      "available",
      "offline",
      "error",
      "unsupported",
      null,
    ] as const) {
      expect(serverUnreachableWarningPhase(phase)).toBeNull();
    }
  });
});
