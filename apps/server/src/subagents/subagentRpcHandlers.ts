import {
  DEFAULT_SUBAGENT_FREE_TIER_MODELS,
  SubagentEditError,
  WS_METHODS,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as ServerConfig from "../config.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TaskBoardService from "../taskBoard/TaskBoardService.ts";
import { isPathInRoot } from "../taskBoard/aiosWorkspaces.ts";
import * as UsageService from "../usage/UsageService.ts";
import { SpawnApprovals } from "./SpawnApprovals.ts";
import * as SubagentRuns from "./SubagentRuns.ts";
import { readAiosModelTiersNear } from "./spawnTiers.ts";
import { listSubagents, subagentSources } from "./subagentCatalog.ts";
import * as SubagentDraftLive from "./subagentDraftLive.ts";
import {
  createStudioSubagent,
  deleteStudioSubagent,
  duplicateStudioSubagent,
  updateStudioSubagent,
} from "./subagentStudioWrites.ts";
import { wakeThreadAfterLateSpawnApproval } from "./wakeAfterSpawnApproval.ts";
import { subagentWorkspaceProjects } from "./workspaceProjects.ts";
import { readTaskBoardProjects } from "../taskBoard/taskBoardProjects.ts";
import type { FeatureRpcHandlers } from "../wsRpcHandlers.ts";

/** Subagent calls of the app. `ws.ts` joins them with the calls of the other features. */
export const makeSubagentRpcHandlers = Effect.gen(function* () {
  const threadManagement = yield* ThreadManagementService.ThreadManagementService;
  const projectService = yield* ProjectService.ProjectService;
  const usage = yield* UsageService.UsageService;
  const config = yield* ServerConfig.ServerConfig;
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const taskBoard = yield* TaskBoardService.TaskBoardService;
  const spawnApprovals = yield* SpawnApprovals;
  yield* spawnApprovals.keepStatsIn(`${config.stateDir}/subagent-stats.json`);
  // Studio writes see only the request's workspace: its root and the projects inside it.
  const studioWriteScope = Effect.fn("subagents.studioWriteScope")(function* (
    workspaceId: string | undefined,
  ) {
    const allProjects = yield* allTaskBoardProjects.pipe(Effect.orElseSucceed(() => []));
    const aiosRoot = yield* taskBoard.aiosRoot(allProjects, workspaceId);
    if (workspaceId !== undefined && aiosRoot === null) {
      return yield* new SubagentEditError({ message: "That workspace is not available." });
    }
    const projects =
      workspaceId === undefined
        ? allProjects
        : allProjects.filter(
            (project) => aiosRoot !== null && isPathInRoot(aiosRoot, project.workspaceRoot),
          );
    const appFreeModels = yield* serverSettings.getSettings.pipe(
      Effect.map((settings) => settings.subagentFreeTierModels),
      Effect.orElseSucceed(() => DEFAULT_SUBAGENT_FREE_TIER_MODELS),
    );
    return { aiosRoot, projects, appFreeModels };
  });
  const studioWrite = Effect.fn("subagents.studioWrite")(function* <A>(
    workspaceId: string | undefined,
    write: (scope: Effect.Success<ReturnType<typeof studioWriteScope>>) => A,
  ) {
    const scope = yield* studioWriteScope(workspaceId);
    return yield* Effect.try({
      try: () => write(scope),
      catch: (error) =>
        new SubagentEditError({ message: error instanceof Error ? error.message : String(error) }),
    });
  });
  const allTaskBoardProjects = readTaskBoardProjects(projectService);
  const subagentRuns = yield* SubagentRuns.SubagentRuns;
  // The creator draft reads the AIOS model map, so a model it marks free needs no confirm.
  const subagentDraft = yield* SubagentDraftLive.make({
    cwd: config.cwd,
    aiosTiers: studioWriteScope(undefined).pipe(
      Effect.map(({ aiosRoot }) =>
        aiosRoot === null ? null : readAiosModelTiersNear(`${aiosRoot}/.agents/subagents/x.md`),
      ),
      Effect.orElseSucceed(() => null),
    ),
  });

  const handlers: FeatureRpcHandlers<`subagents.${string}` | `subagentRuns.${string}`> = {
    [WS_METHODS.subagentsSubscribeSpawnApprovals]: () => spawnApprovals.pending,
    [WS_METHODS.subagentsRespondSpawnApproval]: (input) =>
      spawnApprovals.respond(input).pipe(
        Effect.tap(({ approval, hadWaiter }) =>
          hadWaiter
            ? Effect.void
            : wakeThreadAfterLateSpawnApproval({
                threadManagement,
                approval,
                decision: input.decision,
              }),
        ),
        Effect.as({}),
      ),
    // Request instrumentation already owns the span.
    [WS_METHODS.subagentsList]: Effect.fnUntraced(function* (input) {
      const allProjects = yield* allTaskBoardProjects.pipe(Effect.orElseSucceed(() => []));
      const aiosRoot = yield* taskBoard.aiosRoot(allProjects, input.workspaceId);
      // A scoped request sees only the projects inside its own workspace (ADR-0080).
      const projects = subagentWorkspaceProjects(allProjects, aiosRoot, input.workspaceId);
      const appFreeModels = yield* serverSettings.getSettings.pipe(
        Effect.map((settings) => settings.subagentFreeTierModels),
        Effect.orElseSucceed(() => DEFAULT_SUBAGENT_FREE_TIER_MODELS),
      );
      const entries = yield* Effect.sync(() =>
        listSubagents({ sources: subagentSources({ aiosRoot, projects }), appFreeModels }),
      );
      return { aiosRoot, entries, stats: yield* spawnApprovals.stats };
    }),
    [WS_METHODS.subagentsUpdate]: (input) =>
      studioWrite(input.workspaceId, (scope) => updateStudioSubagent(scope, input)),
    [WS_METHODS.subagentsCreate]: (input) =>
      studioWrite(input.workspaceId, (scope) => createStudioSubagent(scope, input)),
    [WS_METHODS.subagentsDelete]: (input) =>
      studioWrite(input.workspaceId, (scope) => deleteStudioSubagent(scope, input)),
    [WS_METHODS.subagentsDraft]: (input) => subagentDraft(input),
    [WS_METHODS.subagentsDuplicate]: (input) =>
      studioWrite(input.workspaceId, (scope) => duplicateStudioSubagent(scope, input)),
    [WS_METHODS.subagentRunsList]: (input) => subagentRuns.list(input, usage.rateFor),
    [WS_METHODS.subagentRunsThreadCosts]: (input) => subagentRuns.threadCosts(input, usage.rateFor),
  };
  return handlers;
});
