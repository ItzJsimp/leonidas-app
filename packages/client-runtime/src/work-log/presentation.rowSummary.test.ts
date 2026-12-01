import { describe, expect, it } from "vite-plus/test";

import { ThreadId, TurnItemId, type OrchestrationV2TurnItem } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import {
  summarizeToolGroup,
  toolGroupLineStats,
  workEntryCommandDescription,
  workEntryLineStats,
  type WorkLogPresentationEntry,
} from "./presentation.js";

const itemBase = {
  threadId: ThreadId.make("thread"),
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
} as const;

function commandEntry(
  id: string,
  fields: Partial<Extract<OrchestrationV2TurnItem, { type: "command_execution" }>> = {},
): WorkLogPresentationEntry {
  return {
    id,
    createdAt: "2026-01-01T00:00:00.000Z",
    label: "Ran command",
    tone: "tool",
    itemType: "command_execution",
    toolLifecycleStatus: "completed",
    structuredPayload: {
      ...itemBase,
      id: TurnItemId.make(id),
      type: "command_execution",
      input: "pnpm test",
      exitCode: 0,
      ...fields,
    },
  };
}

function fileChangeEntry(
  id: string,
  fields: Partial<Extract<OrchestrationV2TurnItem, { type: "file_change" }>> = {},
): WorkLogPresentationEntry {
  return {
    id,
    createdAt: "2026-01-01T00:00:00.000Z",
    label: "Changed file",
    tone: "tool",
    itemType: "file_change",
    toolLifecycleStatus: "completed",
    structuredPayload: {
      ...itemBase,
      id: TurnItemId.make(id),
      type: "file_change",
      fileName: "src/a.ts",
      ...fields,
    },
  };
}

describe("workEntryCommandDescription", () => {
  it("returns the trimmed title the agent wrote", () => {
    expect(
      workEntryCommandDescription(commandEntry("c1", { description: "  Run the tests  " })),
    ).toBe("Run the tests");
  });

  it("returns nothing when the provider sent no title", () => {
    expect(workEntryCommandDescription(commandEntry("c1"))).toBeUndefined();
    expect(workEntryCommandDescription(commandEntry("c1", { description: "   " }))).toBeUndefined();
    expect(workEntryCommandDescription(fileChangeEntry("f1"))).toBeUndefined();
  });
});

describe("summarizeToolGroup failed count", () => {
  it("adds (N failed) to the count of the failed kind", () => {
    const summary = summarizeToolGroup([commandEntry("c1"), commandEntry("c2", { exitCode: 1 })]);
    expect(summary).toEqual({ summary: "Ran 2 commands (1 failed)", hasFailure: true });
  });

  it("adds nothing when every call passed", () => {
    expect(summarizeToolGroup([commandEntry("c1"), commandEntry("c2")]).summary).toBe(
      "Ran 2 commands",
    );
  });
});

describe("line stats", () => {
  it("reads the counts of one file change", () => {
    expect(workEntryLineStats(fileChangeEntry("f1", { additions: 36, deletions: 12 }))).toEqual({
      additions: 36,
      deletions: 12,
    });
    expect(workEntryLineStats(fileChangeEntry("f1", { additions: 4 }))).toEqual({
      additions: 4,
      deletions: 0,
    });
  });

  it("returns nothing for a change without counts or for other tools", () => {
    expect(workEntryLineStats(fileChangeEntry("f1"))).toBeNull();
    expect(workEntryLineStats(commandEntry("c1"))).toBeNull();
  });

  it("adds up the known counts in a group and skips unknown ones", () => {
    expect(
      toolGroupLineStats([
        commandEntry("c1"),
        fileChangeEntry("f1", { additions: 10, deletions: 3 }),
        fileChangeEntry("f2", { additions: 8, deletions: 14 }),
        fileChangeEntry("f3"),
      ]),
    ).toEqual({ additions: 18, deletions: 17 });
  });

  it("returns nothing when no call reports counts", () => {
    expect(toolGroupLineStats([commandEntry("c1"), fileChangeEntry("f1")])).toBeNull();
  });
});
