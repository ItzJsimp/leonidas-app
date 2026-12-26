import { ProjectId, ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { scheduledJobInput } from "./readyJobs.logic";

it.each([
  ["full-access", "auto"],
  ["auto-accept-edits", "auto-accept-edits"],
  ["approval-required", "approval-required"],
] as const)("saves a job as at most Auto when the default is %s", (runtimeMode, saved) => {
  const input = scheduledJobInput({
    title: "Morning summary",
    prompt: "Summarize",
    schedule: { type: "fixed_time", timeOfDay: "08:00" },
    projectId: ProjectId.make("project-1"),
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    runtimeMode,
  });
  expect(input.runtimeMode).toBe(saved);
});
