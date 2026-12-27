import { assert } from "@effect/vitest";
import type { ProviderReplayTranscript } from "@t3tools/contracts";

import type { OrchestratorV2ScenarioResult } from "../../OrchestratorScenario.ts";
import {
  assertBaseProjection,
  assertSemanticProjectionIntegrity,
  assertUserMessagesInclude,
  projectionFor,
} from "../shared.ts";
import { FAILED_TURN_CLOSES_OPEN_COMMAND_PROMPT } from "./input.ts";

export function assertFailedTurnClosesOpenCommandOutput(
  result: OrchestratorV2ScenarioResult,
  transcript: ProviderReplayTranscript,
) {
  assertBaseProjection({ result, transcript, runCount: 1, runStatuses: ["failed"] });
  const projection = projectionFor(result, transcript.scenario);
  assertSemanticProjectionIntegrity(projection);
  assertUserMessagesInclude(projection, [FAILED_TURN_CLOSES_OPEN_COMMAND_PROMPT]);

  // The provider never marked this command as background work, so nothing may wait on it.
  const command = projection.turnItems.find((item) => item.type === "command_execution");
  assert.equal(command?.status, "interrupted");
  assert.isNotNull(command?.completedAt);
  const shell = result.shellSnapshot.threads.find((thread) => thread.id === projection.thread.id);
  assert.deepEqual(shell?.pendingBackgroundTasks ?? [], []);
  assert.equal(projection.runs[0]?.status, "failed");
}
