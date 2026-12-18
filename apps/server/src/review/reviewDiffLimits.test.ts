import type { ReviewDiffPreviewResult } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";

import {
  capPreview,
  cut,
  isRepositoryPath,
  MAX_DIFF_CHARS,
  MAX_FILE_CHARS,
} from "./reviewDiffLimits.ts";

const preview = (sources: ReadonlyArray<unknown>) =>
  ({ cwd: "/repo", generatedAt: "x", sources }) as unknown as ReviewDiffPreviewResult;
const source = (diff: string, truncated = false) => ({
  id: "s",
  kind: "working-tree",
  title: "Changes",
  baseRef: null,
  headRef: null,
  diff,
  diffHash: "h",
  truncated,
});

describe("capPreview", () => {
  it("returns no sources for an empty diff", () => {
    expect(capPreview(preview([])).sources).toEqual([]);
  });

  it("cuts an over-size diff and flags it", () => {
    const [capped] = capPreview(preview([source("x".repeat(MAX_DIFF_CHARS + 5))])).sources;
    expect(capped?.diff.length).toBe(MAX_DIFF_CHARS);
    expect(capped?.truncated).toBe(true);
  });

  it("keeps the server's own truncated flag", () => {
    expect(capPreview(preview([source("small", true)])).sources[0]?.truncated).toBe(true);
  });
});

describe("cut", () => {
  it("caps a single-file read at MAX_FILE_CHARS and flags it", () => {
    const capped = cut("y".repeat(MAX_FILE_CHARS + 1), MAX_FILE_CHARS);
    expect(capped.text.length).toBe(MAX_FILE_CHARS);
    expect(capped.truncated).toBe(true);
  });
});

describe("isRepositoryPath", () => {
  it("accepts a path inside the repository", () => {
    expect(isRepositoryPath("apps/server/src/a.ts")).toBe(true);
  });
  it("rejects a path that leaves it", () => {
    for (const bad of ["../x", "a/../../x", "/etc/passwd", "C:\\x", "\\x", "", "a//b"])
      expect(isRepositoryPath(bad)).toBe(false);
  });
});
