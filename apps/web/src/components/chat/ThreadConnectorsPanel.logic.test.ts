import { describe, expect, it } from "vite-plus/test";

import { needsReconnect, sortConnectors } from "./ThreadConnectorsPanel";

describe("sortConnectors", () => {
  it("lists connectors that need action first, then by name", () => {
    const sorted = sortConnectors([
      { name: "notion", status: "connected" },
      { name: "gmail", status: "needs-auth" },
      { name: "doop", status: "connected" },
      { name: "mem0", status: "failed" },
    ]);
    expect(sorted.map((server) => server.name)).toEqual(["gmail", "mem0", "doop", "notion"]);
  });

  it("offers reconnect only for failed or logged-out connectors", () => {
    expect(needsReconnect({ name: "a", status: "failed" })).toBe(true);
    expect(needsReconnect({ name: "a", status: "needs-auth" })).toBe(true);
    expect(needsReconnect({ name: "a", status: "pending" })).toBe(false);
    expect(needsReconnect({ name: "a", status: "disabled" })).toBe(false);
  });
});
