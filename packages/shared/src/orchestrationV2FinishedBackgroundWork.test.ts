import { describe, expect, it } from "vite-plus/test";

import { deriveFinishedBackgroundWork } from "./orchestrationV2PendingBackgroundWork.ts";

const at = (epochMilliseconds: number) => ({ epochMilliseconds });
const item = (
  id: string,
  status: "completed" | "failed" | "running",
  completedAt: number | null,
  runId = "run-1",
) => ({
  id,
  type: "command_execution" as const,
  status,
  title: null,
  runId,
  input: `cmd ${id}`,
  completedAt: completedAt === null ? null : at(completedAt),
});

describe("deriveFinishedBackgroundWork", () => {
  const runs = [{ id: "run-1", completedAt: at(1_000) }];

  it("keeps work that ended after its run, newest first, with failures marked", () => {
    const result = deriveFinishedBackgroundWork({
      runs,
      turnItems: [item("a", "completed", 2_000), item("b", "failed", 3_000)],
    });
    expect(result.map((task) => [task.description, task.failed])).toEqual([
      ["cmd b", true],
      ["cmd a", false],
    ]);
  });

  it("skips foreground work, running work and runs that have not ended", () => {
    const result = deriveFinishedBackgroundWork({
      runs: [...runs, { id: "run-2", completedAt: null }],
      turnItems: [
        item("fg", "completed", 900),
        item("live", "running", null),
        item("open", "completed", 5_000, "run-2"),
      ],
    });
    expect(result).toEqual([]);
  });
});
