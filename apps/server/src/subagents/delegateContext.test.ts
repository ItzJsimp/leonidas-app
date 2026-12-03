import { describe, expect, it } from "@effect/vitest";

import { RAW_CHILD_DEFAULT_TOOLS, resolveDelegateContext } from "./delegateContext.ts";

const claude = "claudeAgent";

describe("resolveDelegateContext", () => {
  it("starts a plain Claude child raw by default with read-only tools", () => {
    const result = resolveDelegateContext({ request: {}, driver: claude });
    expect(result.kind).toBe("raw");
    if (result.kind === "raw") {
      expect(result.persona.raw).toBe(true);
      expect(result.persona.canSpawn).toBe(false);
      expect(result.persona.tools).toEqual(RAW_CHILD_DEFAULT_TOOLS);
    }
  });

  it("keeps a worktree child, an implementation role and a subagent full under auto", () => {
    expect(
      resolveDelegateContext({ request: { isolation: "worktree" }, driver: claude }).kind,
    ).toBe("full");
    expect(
      resolveDelegateContext({ request: { role: "implementation" }, driver: claude }).kind,
    ).toBe("full");
    expect(resolveDelegateContext({ request: { subagent: "reviewer" }, driver: claude }).kind).toBe(
      "full",
    );
  });

  it("starts a non-Claude child full under auto", () => {
    expect(resolveDelegateContext({ request: {}, driver: "codex" }).kind).toBe("full");
  });

  it("refuses explicit raw on a non-Claude engine", () => {
    const result = resolveDelegateContext({ request: { context: "raw" }, driver: "codex" });
    expect(result.kind).toBe("error");
  });

  it("refuses raw together with a subagent", () => {
    const result = resolveDelegateContext({
      request: { context: "raw", subagent: "reviewer" },
      driver: claude,
    });
    expect(result.kind).toBe("error");
  });

  it("honors explicit full and a custom or empty tool list", () => {
    expect(resolveDelegateContext({ request: { context: "full" }, driver: claude }).kind).toBe(
      "full",
    );
    const none = resolveDelegateContext({ request: { context: "raw", tools: [] }, driver: claude });
    expect(none.kind === "raw" && none.persona.tools.length === 0).toBe(true);
  });
});
