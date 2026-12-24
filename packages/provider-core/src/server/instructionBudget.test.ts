import { describe, expect, it } from "@effect/vitest";
import { AiLevel } from "@t3tools/contracts";

import { LEONIDAS_ORCHESTRATION_INSTRUCTIONS } from "./orchestrationInstructions.ts";
import { buildRuntimeInstructions, setSharedBrowserAccess } from "./runtimeInstructions.ts";

/**
 * Every Claude turn carries this app text on top of Claude Code's own prompt. More rules dilute
 * each other, so growth must be a choice: raise the budget in the same change, with the reason.
 * Largest case on 2026-12-05: 21,151 bytes (builder level, shared browser on).
 * 2026-12-20: +300 for the <step_plan> rule, so every provider plans long work the same way.
 * 2026-12-23: +1,400 for <pull_request_handoff>. The engines tell models not to commit unasked, so a
 * short line is not enough to make a pull request the normal end of code work.
 * 2026-12-23: -1,900. Shorter orchestration, canvas, harness and efficiency text.
 */
const CLAUDE_APP_TEXT_BUDGET_BYTES = 21_800;

describe("instruction budget", () => {
  it("keeps the Claude app text under budget at every AI level", () => {
    try {
      for (const browser of [false, true]) {
        setSharedBrowserAccess(browser);
        for (const aiLevel of AiLevel.literals) {
          const text =
            buildRuntimeInstructions({ harness: "Claude Code", ponytailPlugin: false, aiLevel }) +
            LEONIDAS_ORCHESTRATION_INSTRUCTIONS;
          expect(
            Buffer.byteLength(text, "utf8"),
            `${aiLevel}, shared browser ${browser}`,
          ).toBeLessThanOrEqual(CLAUDE_APP_TEXT_BUDGET_BYTES);
        }
      }
    } finally {
      setSharedBrowserAccess(false);
    }
  });
});
