import { ThreadId, TurnItemId, type OrchestrationV2TurnItem } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { countDiffLines, projectTurnItemForWire } from "./WireProjection.ts";

const diff = [
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,3 +1,4 @@",
  " keep",
  "-old line",
  "+new line",
  "+extra line",
  " keep",
].join("\n");

function fileChange(
  fields: Partial<Extract<OrchestrationV2TurnItem, { type: "file_change" }>> = {},
): OrchestrationV2TurnItem {
  return {
    id: TurnItemId.make("file-1"),
    threadId: ThreadId.make("thread-1"),
    runId: null,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 1,
    status: "completed",
    title: null,
    startedAt: null,
    completedAt: null,
    updatedAt: DateTime.makeUnsafe("2026-09-08T00:00:00.000Z"),
    type: "file_change",
    fileName: "src/a.ts",
    diffStr: diff,
    ...fields,
  };
}

describe("countDiffLines", () => {
  it("counts added and removed lines and skips the file headers", () => {
    expect(countDiffLines(diff)).toEqual({ additions: 2, deletions: 1 });
  });

  it("returns nothing for text with no changed line", () => {
    expect(countDiffLines("The file was updated.")).toBeUndefined();
    expect(countDiffLines("")).toBeUndefined();
  });
});

describe("projectTurnItemForWire file changes", () => {
  it("keeps the line counts and drops the diff text", () => {
    const projected = projectTurnItemForWire(fileChange());
    expect(projected).toMatchObject({ type: "file_change", additions: 2, deletions: 1 });
    expect(projected).not.toHaveProperty("diffStr");
  });

  it("keeps counts the provider already sent", () => {
    expect(projectTurnItemForWire(fileChange({ additions: 40, deletions: 5 }))).toMatchObject({
      additions: 40,
      deletions: 5,
    });
  });

  it("adds no counts when there is no diff", () => {
    const projected = projectTurnItemForWire(fileChange({ diffStr: undefined }));
    expect(projected).not.toHaveProperty("additions");
    expect(projected).not.toHaveProperty("deletions");
  });
});
