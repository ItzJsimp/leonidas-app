import { WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as GitWorkflowService from "../git/GitWorkflowService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as TaskBoardService from "../taskBoard/TaskBoardService.ts";
import { appendTradingEvents } from "./appendTradingEvents.ts";
import { crewResult, makeCrewRunner } from "./crewRunner.ts";
import { readTradingState, requireTradingRoot } from "./readTradingState.ts";
import { readDayNote, saveDayNote } from "./tradingDays.ts";
import {
  importTradingExport,
  listTradingImports,
  makeTradingImportWatch,
} from "./tradingImports.ts";
import {
  listResources,
  readLibraryIndex,
  readLibraryPage,
  saveResource,
  searchLibrary,
} from "./tradingLibrary.ts";
import { addManualTrade } from "./tradingManualTrade.ts";
import { savePackConsent } from "./tradingPack.ts";
import { readTradingRiskRules } from "./tradingRiskRules.ts";
import { readScreenshot, saveScreenshot } from "./tradingScreenshots.ts";
import { saveTradingSettings } from "./tradingSettings.ts";
import { readTaskBoardProjects } from "../taskBoard/taskBoardProjects.ts";
import type { FeatureRpcHandlers } from "../wsRpcHandlers.ts";

/** Trading calls of the app. `ws.ts` joins them with the calls of the other features. */
export const makeTradingRpcHandlers = Effect.gen(function* () {
  const projectService = yield* ProjectService.ProjectService;
  const gitWorkflow = yield* GitWorkflowService.GitWorkflowService;
  const taskBoard = yield* TaskBoardService.TaskBoardService;
  const allTaskBoardProjects = readTaskBoardProjects(projectService);
  const tradingImports = makeTradingImportWatch();
  yield* Effect.addFinalizer(() => Effect.sync(tradingImports.close));
  const crewFs = yield* FileSystem.FileSystem;
  const crewPath = yield* Path.Path;
  const crewScope = yield* Effect.scope;
  // Crew sync runs its Git commands through the Git workflow service. Never a password prompt.
  const crewSync = makeCrewRunner({
    scope: crewScope,
    provide: (effect) =>
      effect.pipe(
        Effect.provideService(FileSystem.FileSystem, crewFs),
        Effect.provideService(Path.Path, crewPath),
      ),
    run: (cwd, args) =>
      gitWorkflow
        .runGit({
          operation: "TradingCrewSync",
          cwd,
          args,
          allowNonZeroExit: true,
          timeoutMs: 60_000,
          env: { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
        })
        .pipe(
          Effect.map((result) => ({
            exitCode: Number(result.exitCode),
            stdout: result.stdout,
            stderr: result.stderr,
          })),
          // A Git error reads as a failed command, so the sync reports it and carries on.
          Effect.catch((cause) =>
            Effect.succeed({ exitCode: 1, stdout: "", stderr: String(cause) }),
          ),
        ),
  });
  // Null when no workspace is connected. Each trading function answers that case itself.
  const tradingRoot = (workspaceId: string | undefined) =>
    allTaskBoardProjects.pipe(
      Effect.flatMap((projects) => taskBoard.aiosRoot(projects, workspaceId)),
      Effect.orElseSucceed(() => null),
    );

  const handlers: FeatureRpcHandlers<`trading.${string}`> = {
    [WS_METHODS.tradingImports]: (input) =>
      tradingRoot(input.workspaceId).pipe(
        Effect.flatMap((root) => listTradingImports(root, tradingImports)),
      ),
    [WS_METHODS.tradingImport]: (input) =>
      tradingRoot(input.workspaceId).pipe(
        Effect.flatMap((root) =>
          importTradingExport(root, input, tradingImports).pipe(
            Effect.tap(() => (root === null ? Effect.void : crewSync.poke(root))),
          ),
        ),
      ),
    [WS_METHODS.tradingPackConsent]: (input) =>
      tradingRoot(input.workspaceId).pipe(
        Effect.flatMap(requireTradingRoot),
        Effect.flatMap((root) =>
          savePackConsent(root, { allow: input.allow, sha256: input.sha256 }),
        ),
      ),
    [WS_METHODS.tradingState]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap(readTradingState)),
    [WS_METHODS.tradingAppend]: (input) =>
      tradingRoot(input.workspaceId).pipe(
        Effect.flatMap((root) =>
          appendTradingEvents(root, input.events).pipe(
            Effect.tap(() => (root === null ? Effect.void : crewSync.poke(root))),
          ),
        ),
      ),
    [WS_METHODS.tradingSettingsSave]: (input) =>
      tradingRoot(input.workspaceId).pipe(
        Effect.flatMap(requireTradingRoot),
        Effect.flatMap((root) =>
          saveTradingSettings(root, {
            monthlyFeeCap: input.monthlyFeeCap,
            traderName: input.traderName,
            share: input.share,
            crewSync: input.crewSync,
          }).pipe(Effect.tap(() => crewSync.poke(root))),
        ),
      ),
    [WS_METHODS.tradingCrew]: (input) =>
      tradingRoot(input.workspaceId).pipe(
        Effect.flatMap(requireTradingRoot),
        Effect.tap((root) => crewSync.watch(root)),
        Effect.flatMap(crewResult),
      ),
    [WS_METHODS.tradingCrewSync]: (input) =>
      tradingRoot(input.workspaceId).pipe(
        Effect.flatMap(requireTradingRoot),
        Effect.flatMap(crewSync.syncNow),
      ),
    [WS_METHODS.tradingTradeAdd]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => addManualTrade(root, input))),
    [WS_METHODS.tradingDayRead]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => readDayNote(root, input))),
    [WS_METHODS.tradingDaySave]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => saveDayNote(root, input))),
    [WS_METHODS.tradingScreenshotSave]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => saveScreenshot(root, input))),
    [WS_METHODS.tradingScreenshotRead]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => readScreenshot(root, input))),
    [WS_METHODS.tradingRiskRules]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap(readTradingRiskRules)),
    [WS_METHODS.tradingLibraryIndex]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap(readLibraryIndex)),
    [WS_METHODS.tradingLibraryPage]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => readLibraryPage(root, input))),
    [WS_METHODS.tradingLibrarySearch]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => searchLibrary(root, input))),
    [WS_METHODS.tradingResourceSave]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap((root) => saveResource(root, input))),
    [WS_METHODS.tradingResourceList]: (input) =>
      tradingRoot(input.workspaceId).pipe(Effect.flatMap(listResources)),
  };
  return handlers;
});
