import {
  SCHEDULED_TASK_STOPPED_REASON,
  ThreadId,
  type ModelSelection,
  type ProjectId,
  type ScheduledTaskId,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import { readDollarsToday } from "../duties/dailySpend.ts";
import { brakeHit } from "../duties/duty.ts";
import { dutyStateFile, readDutyState } from "../duties/dutyLoop.ts";
import { engineConditions, enginePaid } from "../duties/liveConditions.ts";
import { appendDraft } from "../events/eventsRpc.ts";
import { spawnQuotaBlock, subagentCapFor } from "../mcp/spawnQuotaGuard.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as SubagentRuns from "../subagents/SubagentRuns.ts";
import { TaskBoardService } from "../taskBoard/TaskBoardService.ts";
import * as UsageService from "../usage/UsageService.ts";

/** What an automation run must pass, and who hears about it. */
export class ScheduledTaskGuard extends Context.Service<
  ScheduledTaskGuard,
  {
    /** Why a run may not start now, as one sentence for the user, or null. */
    readonly blockReason: (task: {
      readonly id: ScheduledTaskId;
      readonly threadId: string | null;
      readonly modelSelection: ModelSelection;
    }) => Effect.Effect<string | null>;
    /** The Project chat that shows this project's automation results, or null to run as before. */
    readonly projectChat: (projectId: ProjectId) => Effect.Effect<ThreadId | null>;
    /** Tells the user once that 3 failed runs turned an automation off. */
    readonly notifyStopped: (task: {
      readonly id: string;
      readonly title: string;
      readonly lastRunAt: string | null;
    }) => Effect.Effect<void>;
  }
>()("t3/scheduledTasks/ScheduledTaskGuard") {}

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const settingsService = yield* ServerSettings.ServerSettingsService;
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const subagentRuns = yield* SubagentRuns.SubagentRuns;
  const usageService = yield* UsageService.UsageService;
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const projects = yield* ProjectService.ProjectService;
  const taskBoard = yield* TaskBoardService;
  const projections = yield* ProjectionStore.ProjectionStoreV2;

  const projectChat: ScheduledTaskGuard["Service"]["projectChat"] = Effect.fn(
    "ScheduledTaskGuard.projectChat",
  )(
    function* (projectId) {
      if (!(yield* settingsService.getSettings).projectChatEnabled) return null;
      const chatId = yield* projections.getProjectChatId(projectId);
      if (chatId === null) return null;
      const shell = yield* threads.getThreadShell(chatId);
      return shell !== null && shell.archivedAt === null ? chatId : null;
    },
    // A run that cannot find the chat still runs, the way it did before.
    Effect.catch((cause) =>
      Effect.logWarning("Could not read the Project chat", { cause }).pipe(Effect.as(null)),
    ),
  );

  const blockReason: ScheduledTaskGuard["Service"]["blockReason"] = Effect.fn(
    "ScheduledTaskGuard.blockReason",
  )(
    function* (task) {
      const duties = readDutyState(dutyStateFile(config.stateDir));
      if (duties.pausedAll) return "Skipped because all automatic work is paused.";
      // A run in an existing chat uses that chat's account, not the one saved on the task.
      const selection =
        task.threadId === null
          ? task.modelSelection
          : yield* threads.getThreadShell(ThreadId.make(task.threadId)).pipe(
              Effect.map((shell) => shell?.modelSelection ?? task.modelSelection),
              Effect.orElseSucceed(() => task.modelSelection),
            );
      const providers = yield* registry.getProviders;
      const settings = yield* settingsService.getSettings;
      const nowMs = yield* Clock.currentTimeMillis;
      const account = selection.instanceId;
      const engine = `${account}/${selection.model}`;
      const paid = enginePaid(providers, engine, nowMs);
      const dollarsToday = paid
        ? yield* readDollarsToday(
            { subagentRuns, usageService },
            { threadId: task.id, account, nowMs },
          )
        : 0;
      const brakes = duties.brakes;
      switch (
        brakeHit(
          brakes,
          engineConditions({ providers, engine, nowMs, dollarsToday, cpuBusy: false }),
        )
      ) {
        case "away-hours":
          return "Skipped because this is outside the hours you allow for automatic work.";
        case "quota-reserve":
          return "Skipped to keep the part of this account's limit that you reserved for your own chats.";
        case "dollar-cap":
          return `Skipped because today's spending reached your $${brakes.dailyDollarCap} limit for automatic work.`;
        case null:
          break;
      }
      const target = providers.find((provider) => provider.instanceId === account);
      const full = spawnQuotaBlock({
        target,
        providers,
        blockPercent: settings.subagentQuotaBlockPercent,
        nowMs,
        isRunnable: () => false,
      });
      if (full !== null) {
        return `Skipped because this account has reached ${settings.subagentQuotaBlockPercent}% of its plan limit.`;
      }
      const cap = subagentCapFor(target, settings.subagentDailyCapUsd);
      if (paid && dollarsToday >= cap) {
        return `Skipped because today's spending on this account reached your $${cap} daily limit.`;
      }
      return null;
    },
    // A limit that cannot be read must not let a run through.
    Effect.catch((cause) =>
      Effect.logWarning("Could not read automation limits", { cause }).pipe(
        Effect.as("Skipped because your spending limits could not be read."),
      ),
    ),
  );

  const notifyStopped: ScheduledTaskGuard["Service"]["notifyStopped"] = (task) =>
    projects.snapshot.pipe(
      Effect.flatMap((snapshot) => taskBoard.aiosRoot(snapshot.projects)),
      // With no AIOS there is no feed; an open app raises the same notice itself.
      Effect.flatMap((root) =>
        root === null
          ? Effect.void
          : appendDraft(root, {
              level: "needs_you",
              type: "automation.stopped",
              title: `Automation turned off: ${task.title}`.slice(0, 80),
              body: SCHEDULED_TASK_STOPPED_REASON,
              actor: { kind: "app", name: "Leonidas" },
              target: { automation: task.id },
              dedupe: `automation.stopped:${task.id}:${task.lastRunAt}`.slice(0, 200),
            }),
      ),
      Effect.asVoid,
      Effect.catchCause((cause) => Effect.logWarning("automation notice failed", { cause })),
    );

  return ScheduledTaskGuard.of({ blockReason, projectChat, notifyStopped });
});

export const layer = Layer.effect(ScheduledTaskGuard, make);

/** No limits, notices or Project chat, for tests of the service's other behaviour. */
export const openTestLayer = Layer.succeed(ScheduledTaskGuard, {
  blockReason: () => Effect.succeed(null),
  projectChat: () => Effect.succeed(null),
  notifyStopped: () => Effect.void,
});
