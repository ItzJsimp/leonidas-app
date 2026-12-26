import { ProviderInstanceId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import type * as SubagentRuns from "../subagents/SubagentRuns.ts";
import type * as UsageService from "../usage/UsageService.ts";

/**
 * Dollars spent on one paid account since local midnight, from the same feed the spawn gate reads.
 * A read that fails counts as at the cap, so a paid run never starts blind.
 */
export const readDollarsToday = (
  services: {
    readonly subagentRuns: SubagentRuns.SubagentRuns["Service"];
    readonly usageService: UsageService.UsageService["Service"];
  },
  input: { readonly threadId: string; readonly account: string; readonly nowMs: number },
) =>
  services.subagentRuns
    .spawnContext(
      {
        threadId: input.threadId,
        account: ProviderInstanceId.make(input.account),
        includeAutomationRuns: true,
        sinceIso: DateTime.formatIso(
          DateTime.toUtc(
            DateTime.startOf(
              DateTime.makeZonedUnsafe(input.nowMs, { timeZone: DateTime.zoneMakeLocal() }),
              "day",
            ),
          ),
        ),
      },
      services.usageService.rateFor,
    )
    .pipe(
      Effect.map((facts) => facts.spendUsd),
      Effect.orElseSucceed(() => Number.POSITIVE_INFINITY),
    );
