/** The live native spawn gate: it reads settings, run history and prices, then asks the card. */
import type {
  OrchestratorMcpFailure,
  ServerSettingsError,
  SubagentRunsError,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { spawnQuotaBlock, subagentCapFor } from "../mcp/spawnQuotaGuard.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as UsageService from "../usage/UsageService.ts";
import { confirmDelegatedSpawn } from "./confirmPersonaSpawn.ts";
import { latestProviders } from "./providerSnapshots.ts";
import {
  NativeSpawnGate,
  type NativeSpawnRequest,
  type NativeSpawnVerdict,
} from "./nativeSpawnGate.ts";
import * as SubagentRuns from "./SubagentRuns.ts";

export const make = Effect.gen(function* () {
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const subagentRuns = yield* SubagentRuns.SubagentRuns;
  const usageService = yield* UsageService.UsageService;

  const check = Effect.fn("NativeSpawnGate.check")(function* (
    request: NativeSpawnRequest,
  ): Effect.fn.Return<
    NativeSpawnVerdict,
    ServerSettingsError | SubagentRunsError | OrchestratorMcpFailure
  > {
    const settings = yield* serverSettings.getSettings;
    const providers = latestProviders();
    const target = providers.find((provider) => provider.instanceId === request.instanceId);
    // The same plan quota block as leo_delegate_task: a plan account has no dollar cap.
    const quotaBlock = spawnQuotaBlock({
      target,
      providers,
      blockPercent: settings.subagentQuotaBlockPercent,
      nowMs: yield* Clock.currentTimeMillis,
      isRunnable: (provider) => provider.enabled && provider.models.length > 0,
    });
    if (quotaBlock !== null) return { allow: false, message: `No subagent started. ${quotaBlock}` };
    const dayStart = DateTime.startOf(
      DateTime.makeZonedUnsafe(yield* Clock.currentTimeMillis, {
        timeZone: DateTime.zoneMakeLocal(),
      }),
      "day",
    );
    const factsInput = {
      threadId: request.threadId,
      account: request.instanceId,
      sinceIso: DateTime.formatIso(DateTime.toUtc(dayStart)),
    };
    const facts = yield* subagentRuns.spawnContext(factsInput, usageService.rateFor);
    const rate =
      usageService.rateFor === undefined ? null : yield* usageService.rateFor(request.model);
    // A native child is stored only after the SDK starts it, so its slot ends by time, not here.
    yield* confirmDelegatedSpawn({
      parent: { thread: { id: request.threadId, title: request.threadTitle } },
      cwd: request.cwd,
      task: request.task,
      model: request.model,
      // The card shows the account's name, not its id.
      account:
        settings.providerInstances[request.instanceId as keyof typeof settings.providerInstances]
          ?.displayName ?? request.account,
      instanceId: request.instanceId,
      reason: request.reason,
      appFreeModels: settings.subagentFreeTierModels,
      // One card for one tool call: the same id joins a retry of the same call.
      approvalId: `spawn:${request.threadId}:native:${request.toolUseId}`,
      label: request.label,
      untilAnswered: true,
      gate: {
        // A failed recount keeps the first count, so the gate never fails open on it.
        recountRunning: subagentRuns.spawnContext(factsInput, usageService.rateFor).pipe(
          Effect.map((next) => next.runningChildren),
          Effect.orElseSucceed(() => facts.runningChildren),
        ),
        // A native subagent is one level below the chat that runs it.
        callerDepth: facts.depth + (request.callerIsSubagent ? 1 : 0),
        callerCanSpawn: facts.callerCanSpawn && !request.callerIsSubagent,
        runningChildren: facts.runningChildren,
        todaySpendUsd: facts.spendUsd,
        dailyCapUsd: subagentCapFor(target, settings.subagentDailyCapUsd),
        agentStartsAllowed: settings.subagentAgentStartsEnabled,
        maxRunningChildren: settings.subagentMaxRunningChildren,
        bannedModels: settings.subagentBannedModels,
        rate,
      },
    });
    return { allow: true };
  });

  return NativeSpawnGate.of({
    check: (request) =>
      check(request).pipe(
        Effect.catch((error) =>
          Effect.succeed<NativeSpawnVerdict>({
            allow: false,
            message: `No subagent started. ${error.message}`,
          }),
        ),
      ),
  });
});

export const layer = Layer.effect(NativeSpawnGate, make);
