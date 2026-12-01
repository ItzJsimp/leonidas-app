import { describe, expect, it } from "vite-plus/test";
import { ThreadId, TurnItemId, type OrchestrationV2TurnItem } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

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

function workEntry(index: number, item: OrchestrationV2TurnItem) {
  const createdAt = `2026-01-01T00:00:0${index}Z`;
  return {
    id: `work-entry-${index}`,
    kind: "work" as const,
    createdAt,
    entry: {
      id: `work-${index}`,
      createdAt,
      label: item.type === "command_execution" ? "Ran command" : "Changed file",
      tone: "tool" as const,
      itemType: item.type,
      toolLifecycleStatus: "completed" as const,
      structuredPayload: item,
      ...(item.type === "command_execution" ? { command: item.input } : {}),
      ...(item.type === "file_change" ? { changedFiles: [item.fileName] } : {}),
    },
  };
}

function derive(items: ReadonlyArray<OrchestrationV2TurnItem>) {
  return deriveMessagesTimelineRows({
    timelineEntries: items.map((item, index) => workEntry(index, item)),
    isWorking: false,
    activeTurnStartedAt: null,
    turnDiffSummaries: [],
    supportsConversationRollback: false,
  });
}

const edit = (id: string, fields: { additions?: number; deletions?: number }) =>
  ({
    ...itemBase,
    id: TurnItemId.make(id),
    type: "file_change",
    fileName: `src/${id}.ts`,
    ...fields,
  }) satisfies OrchestrationV2TurnItem;

const command = (id: string, description?: string) =>
  ({
    ...itemBase,
    id: TurnItemId.make(id),
    type: "command_execution",
    input: "pnpm test",
    exitCode: 0,
    ...(description === undefined ? {} : { description }),
  }) satisfies OrchestrationV2TurnItem;

describe("work group rows", () => {
  it("shows the summed line counts of the group's file changes", () => {
    const rows = derive([
      command("c1"),
      edit("a", { additions: 10, deletions: 3 }),
      edit("b", { additions: 8, deletions: 14 }),
    ]);
    expect(rows.find((row) => row.kind === "work-toggle")).toMatchObject({
      lineStats: { additions: 18, deletions: 17 },
    });
  });

  it("leaves the counts out when no change reports them", () => {
    const rows = derive([command("c1"), edit("a", {}), edit("b", {})]);
    expect(rows.find((row) => row.kind === "work-toggle")).not.toHaveProperty("lineStats");
  });

  it("titles a group of one command with the title the agent wrote", () => {
    const rows = derive([command("c1", "Run the guard tests")]);
    expect(rows[0]).toMatchObject({ kind: "work", displayLabel: "Run the guard tests" });
  });

  it("counts a group of several commands even when each has a title", () => {
    const rows = derive([command("c1", "Run the guard tests"), command("c2", "Check types")]);
    expect(rows.find((row) => row.kind === "work-toggle")).toMatchObject({
      summary: "Ran 2 commands",
    });
  });
});
