import { describe, expect, it } from "vite-plus/test";

import { diffEmptyMessage } from "./diffPanel.logic";

describe("diffEmptyMessage", () => {
  it("never tells a Git scope to choose another reply", () => {
    for (const scope of ["branch", "unstaged"] as const) {
      expect(diffEmptyMessage({ scope, baseRef: "main", replyCount: 3 })).not.toContain("reply");
    }
  });

  it("names the branch it compared with", () => {
    expect(diffEmptyMessage({ scope: "branch", baseRef: "main", replyCount: 0 })).toBe(
      "No changes compared with main.",
    );
  });

  it("offers another reply only when there is one", () => {
    expect(diffEmptyMessage({ scope: "turn", baseRef: null, replyCount: 1 })).not.toContain(
      "another",
    );
    expect(diffEmptyMessage({ scope: "turn", baseRef: null, replyCount: 2 })).toContain("another");
  });
});
