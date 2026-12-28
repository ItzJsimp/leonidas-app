import { describe, expect, it } from "vite-plus/test";

import { OrchestrationV2RunStatus } from "./orchestrationV2.ts";
import { isRunEnded, isRunOpen, isRunReplying, isRunStarted } from "./runStatus.ts";

const matching = (rule: (status: OrchestrationV2RunStatus) => boolean) =>
  OrchestrationV2RunStatus.literals.filter(rule);

describe("run status rules", () => {
  it("answers each question for every status", () => {
    expect(matching(isRunOpen)).toEqual(["preparing", "queued", "starting", "running", "waiting"]);
    expect(matching(isRunStarted)).toEqual(["preparing", "starting", "running", "waiting"]);
    expect(matching(isRunReplying)).toEqual(["preparing", "starting", "running"]);
    expect(matching(isRunEnded)).toEqual([
      "completed",
      "interrupted",
      "failed",
      "cancelled",
      "rolled_back",
    ]);
  });

  it("answers no for a thread that has no run", () => {
    for (const rule of [isRunOpen, isRunStarted, isRunReplying, isRunEnded]) {
      expect([rule("idle"), rule(null), rule(undefined)]).toEqual([false, false, false]);
    }
  });
});
