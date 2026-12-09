import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { isMemoryPath, threadMemoryFiles } from "./ThreadMemoryRow.logic";

const change = (path: string, status = "completed") =>
  ({
    item: { type: "file_change", status, fileName: path, changes: [{ operation: "update", path }] },
  }) as unknown as OrchestrationV2ProjectedTurnItem;

describe("isMemoryPath", () => {
  it("matches Claude and AIOS memory folders only", () => {
    expect(isMemoryPath("C:/Users/a/.claude-x/projects/D--app/memory/note.md")).toBe(true);
    expect(isMemoryPath("D:/AIOS/memory/observed/patterns.md")).toBe(true);
    expect(isMemoryPath("D:/AIOS/memory/user.md")).toBe(true);
    expect(isMemoryPath("D:/app/src/memory/cache.ts")).toBe(false);
    expect(isMemoryPath("D:/app/docs/readme.md")).toBe(false);
  });
});

describe("threadMemoryFiles", () => {
  it("lists each saved memory file once and skips failed writes", () => {
    const files = threadMemoryFiles([
      change(String.raw`C:\Users\a\.claude\projects\p\memory\a.md`),
      change("D:/app/src/x.ts"),
      change("C:/Users/a/.claude/projects/p/memory/a.md"),
      change("D:/AIOS/memory/b.md", "failed"),
    ]);
    expect(files).toEqual([{ path: "C:/Users/a/.claude/projects/p/memory/a.md", name: "a.md" }]);
  });

  it("is empty with no items", () => {
    expect(threadMemoryFiles([])).toEqual([]);
  });
});
