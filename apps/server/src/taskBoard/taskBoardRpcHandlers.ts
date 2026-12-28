import { type Project, type ProjectId, TaskBoardReadError, WS_METHODS } from "@t3tools/contracts";
import { onlyCardsLinkedTo, onlyProjectCards } from "@t3tools/shared/taskPresence";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as ProjectService from "../project/ProjectService.ts";
import * as TaskBoardService from "./TaskBoardService.ts";
import { readDailyReview, reopenProofClose } from "./dailyReview.ts";
import { homeNews, homeWeather } from "./homeFeeds.ts";
import * as WorkspacePictures from "./workspacePictures.ts";
import { makeWorkspaceVersioner } from "./workspaceVersion.ts";
import { readTaskBoardProjects } from "./taskBoardProjects.ts";
import type { FeatureRpcHandlers } from "../wsRpcHandlers.ts";

// Shared by every connection, so two clients on one board compare against one copy.
const versionWorkspaceReply = makeWorkspaceVersioner();

/** Task board, workspace, focus and inbox calls of the app. `ws.ts` joins them with the calls of the other features. */
export const makeTaskBoardRpcHandlers = Effect.gen(function* () {
  const projectService = yield* ProjectService.ProjectService;
  const taskBoard = yield* TaskBoardService.TaskBoardService;
  const withTaskBoardProject = Effect.fn("taskBoard.withProject")(function* <A, E, R>(
    projectId: ProjectId,
    use: (project: Project) => Effect.Effect<A, E, R>,
  ) {
    const project = yield* projectService
      .getById(projectId)
      .pipe(
        Effect.mapError((cause) => new TaskBoardReadError({ reason: "project_not_found", cause })),
      );
    if (Option.isNone(project)) {
      return yield* new TaskBoardReadError({ reason: "project_not_found", cause: projectId });
    }
    return yield* use(project.value);
  });
  const allTaskBoardProjects = readTaskBoardProjects(projectService);

  const handlers: FeatureRpcHandlers<`${"taskBoard" | "aiosLimits" | "aiosProjects" | "aiosWorkspaces" | "focus" | "inbox" | "voiceLimit" | "workspacePack"}.${string}`> =
    {
      [WS_METHODS.taskBoardList]: (input) =>
        withTaskBoardProject(input.projectId, (project) => taskBoard.list(project)),
      [WS_METHODS.taskBoardCreate]: (input) =>
        withTaskBoardProject(input.projectId, (project) => taskBoard.create(project, input)),
      [WS_METHODS.taskBoardClaim]: (input) =>
        withTaskBoardProject(input.projectId, (project) => taskBoard.claim(project, input)),
      [WS_METHODS.taskBoardRelease]: (input) =>
        withTaskBoardProject(input.projectId, (project) => taskBoard.release(project, input)),
      [WS_METHODS.taskBoardComplete]: (input) =>
        withTaskBoardProject(input.projectId, (project) => taskBoard.complete(project, input)),
      [WS_METHODS.taskBoardUpdate]: (input) =>
        withTaskBoardProject(input.projectId, (project) => taskBoard.update(project, input)),
      [WS_METHODS.taskBoardSubscribeCompletions]: () => taskBoard.completions,
      [WS_METHODS.focusSubscribe]: (input) =>
        taskBoard.focusChanges.pipe(
          Stream.mapEffect(() =>
            projectService.snapshot.pipe(
              Effect.map((snapshot) => snapshot.projects),
              Effect.orElseSucceed(() => []),
              Effect.flatMap((projects) => taskBoard.focus(projects, input)),
            ),
          ),
        ),
      [WS_METHODS.focusUpdate]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.focusUpdate(input, projects)),
        ),
      [WS_METHODS.focusAttachment]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.focusAttachment(input, projects)),
        ),
      [WS_METHODS.taskBoardWorkspace]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.workspace(projects, input.workspaceId)),
          Effect.map((snapshot) =>
            input.threadId === undefined && input.projectId === undefined
              ? snapshot
              : {
                  member: snapshot.member,
                  aiosRoot: snapshot.aiosRoot,
                  aiosConnected: snapshot.aiosConnected,
                  checkedAt: snapshot.checkedAt,
                  ...(input.projectId === undefined
                    ? { projects: [], tasks: snapshot.tasks }
                    : onlyProjectCards(snapshot, input.projectId)),
                },
          ),
          Effect.map((snapshot) =>
            input.threadId === undefined
              ? snapshot
              : { ...snapshot, tasks: onlyCardsLinkedTo(snapshot.tasks, input.threadId) },
          ),
          // Last, so the version names exactly what this request's filters leave.
          Effect.map((snapshot) => versionWorkspaceReply(input, snapshot)),
        ),
      [WS_METHODS.taskBoardCardUpdate]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.cardUpdate(input, projects)),
        ),
      [WS_METHODS.taskBoardDailyReview]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => readDailyReview(taskBoard, input, projects)),
        ),
      [WS_METHODS.taskBoardProofReopen]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => reopenProofClose(taskBoard, input, projects)),
        ),
      [WS_METHODS.taskBoardRequestAnswer]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.requestAnswer(input, projects)),
        ),
      [WS_METHODS.taskBoardApplyChangeSet]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.applyChangeSet(input, projects)),
        ),
      [WS_METHODS.taskBoardCapSet]: (input) =>
        allTaskBoardProjects.pipe(Effect.flatMap((projects) => taskBoard.capSet(projects, input))),
      [WS_METHODS.taskBoardViews]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.viewsList(projects, input)),
        ),
      [WS_METHODS.taskBoardProperties]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.propertiesList(projects, input.workspaceId)),
        ),
      [WS_METHODS.taskBoardPropertySet]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.propertySet(projects, input)),
        ),
      [WS_METHODS.taskBoardViewsSet]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.viewsSet(projects, input)),
        ),
      [WS_METHODS.aiosLimits]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.aiosLimits(projects, input.workspaceId)),
        ),
      [WS_METHODS.aiosLimitSet]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.aiosLimitSet(projects, input)),
        ),
      [WS_METHODS.voiceLimitGet]: () => taskBoard.voiceLimitGet(),
      [WS_METHODS.voiceLimitSet]: (input) => taskBoard.voiceLimitSet(input.seconds),
      [WS_METHODS.taskBoardCardCreate]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.cardCreate(input, projects)),
        ),
      [WS_METHODS.inboxDrop]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.inboxDrop(input, projects)),
        ),
      [WS_METHODS.inboxUndo]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.inboxUndo(input, projects)),
        ),
      [WS_METHODS.taskBoardHomeWeather]: (input) => Effect.promise(() => homeWeather(input.place)),
      [WS_METHODS.taskBoardHomeNews]: () => Effect.promise(() => homeNews()),
      [WS_METHODS.taskBoardHome]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.home(projects, input.workspaceId)),
        ),
      [WS_METHODS.taskBoardHomePriorityToggle]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.homePriorityToggle(input, projects)),
        ),
      [WS_METHODS.aiosFolderList]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.folderList(projects, input)),
        ),
      [WS_METHODS.aiosUsageShape]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.orElseSucceed(() => []),
          Effect.flatMap((projects) => taskBoard.usageShape(projects, input.workspaceId)),
        ),
      [WS_METHODS.aiosDirection]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.direction(projects, input.workspaceId)),
        ),
      [WS_METHODS.workspacePackWidgets]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.orElseSucceed(() => []),
          Effect.flatMap((projects) => taskBoard.workspacePackWidgets(projects, input.workspaceId)),
        ),
      [WS_METHODS.workspacePackOrg]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.orElseSucceed(() => []),
          Effect.flatMap((projects) => taskBoard.workspacePackOrg(projects, input.workspaceId)),
        ),
      [WS_METHODS.workspacePackOrgChange]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.orElseSucceed(() => []),
          Effect.flatMap((projects) => taskBoard.workspacePackOrgChange(projects, input)),
        ),
      [WS_METHODS.workspacePackOrgDecide]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.orElseSucceed(() => []),
          Effect.flatMap((projects) => taskBoard.workspacePackOrgDecide(projects, input)),
        ),
      [WS_METHODS.aiosWorkspacesList]: () =>
        allTaskBoardProjects.pipe(Effect.flatMap(taskBoard.workspaces)),
      [WS_METHODS.aiosWorkspacesInit]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.workspaceInit(input, projects)),
        ),
      [WS_METHODS.aiosProjectsScaffold]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.projectScaffold(input, projects)),
        ),
      [WS_METHODS.aiosWorkspaceHiddenProjectsSet]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.hiddenProjectsSet(projects, input)),
        ),
      [WS_METHODS.aiosWorkspacePicturesList]: () => WorkspacePictures.listWorkspacePictures(),
      [WS_METHODS.aiosWorkspacePictureSet]: (input) => WorkspacePictures.setWorkspacePicture(input),
      [WS_METHODS.aiosWorkspacePictureRemove]: (input) =>
        WorkspacePictures.removeWorkspacePicture(input),
      [WS_METHODS.taskBoardAiosDetect]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.aiosDetect(input, projects)),
        ),
      [WS_METHODS.taskBoardAiosConfirm]: (input) =>
        allTaskBoardProjects.pipe(
          Effect.flatMap((projects) => taskBoard.aiosConfirm(input, projects)),
        ),
      [WS_METHODS.taskBoardShare]: (input) =>
        withTaskBoardProject(input.projectId, (project) => taskBoard.share(project, input)),
    };
  return handlers;
});
