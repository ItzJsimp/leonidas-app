import { describe, expect, it } from "vite-plus/test";

import { helperWrites } from "./projectChatDelegation.ts";

describe("project chat delegation", () => {
  it("treats a helper as a writer unless it is told to read", () => {
    expect(helperWrites(undefined, undefined)).toBe(true);
    expect(helperWrites("implementation", ["Read", "Edit"])).toBe(true);
    expect(helperWrites("review", undefined)).toBe(false);
    expect(helperWrites(undefined, ["Read", "Grep"])).toBe(false);
    expect(helperWrites(undefined, [])).toBe(false);
  });
});
