import type { OrchestratorFixtureInput } from "../shared.ts";

export const FAILED_TURN_CLOSES_OPEN_COMMAND_PROMPT =
  "Start the dev server in the background with `bun run dev` and keep it running.";

export function failedTurnClosesOpenCommandInput(): OrchestratorFixtureInput {
  return { steps: [{ type: "message", text: FAILED_TURN_CLOSES_OPEN_COMMAND_PROMPT }] };
}
