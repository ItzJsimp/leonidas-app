import {
  CommandId,
  InstructionFileError,
  OrchestrationDispatchCommandError,
  type Project,
  type ProjectEntriesFailure,
  type ProjectFileFailure,
  type ProjectFileOperation,
  ProjectListEntriesError,
  type ProjectMutation,
  ProjectMutationError,
  ProjectReadFileError,
  ProjectSearchContentsError,
  ProjectSearchEntriesError,
  ProjectWriteFileError,
  WS_METHODS,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

import { readCoreSkillUpdate, takeCoreSkill } from "../provider/CoreSkillLinks.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as VoiceKeyStore from "../scribe/VoiceKeyStore.ts";
import * as ServerRuntimeStartup from "../serverRuntimeStartup.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TaskBoardService from "../taskBoard/TaskBoardService.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as VcsStatusBroadcaster from "../vcs/VcsStatusBroadcaster.ts";
import * as KnownWorkspaces from "../workspace/KnownWorkspaces.ts";
import * as PromptPrediction from "../workspace/PromptPrediction.ts";
import * as PromptSuggestion from "../workspace/PromptSuggestion.ts";
import { isListedSkillFile, isSkillRoot, readSkillDetail } from "../workspace/SkillDetail.ts";
import * as SkillPick from "../workspace/SkillPick.ts";
import * as WorkspaceEntries from "../workspace/WorkspaceEntries.ts";
import * as WorkspaceFileSystem from "../workspace/WorkspaceFileSystem.ts";
import * as WorkspacePaths from "../workspace/WorkspacePaths.ts";
import * as ManagedProjectFolders from "./ManagedProjectFolders.ts";
import * as ProjectCloneTracker from "./ProjectCloneTracker.ts";
import * as ProjectEnrichmentService from "./ProjectEnrichmentService.ts";
import { projectMutationOperation } from "./ProjectMutation.ts";
import * as ProjectService from "./ProjectService.ts";
import * as RepositoryIdentityResolver from "./RepositoryIdentityResolver.ts";
import { describeProjectMutationFailure } from "./projectMutationMessage.ts";
import { readTaskBoardProjects } from "../taskBoard/taskBoardProjects.ts";
import type { FeatureRpcHandlers } from "../wsRpcHandlers.ts";

function unexpectedCompatibilityError(error: never): never {
  throw new Error(`Unhandled compatibility error: ${String(error)}`);
}

function projectEntriesFailureContext(error: WorkspaceEntries.WorkspaceEntriesError): {
  readonly failure: ProjectEntriesFailure;
  readonly normalizedCwd?: string;
  readonly timeout?: string;
  readonly detail?: string;
} {
  switch (error._tag) {
    case "WorkspaceRootNotExistsError":
      return {
        failure: "workspace_root_not_found",
        normalizedCwd: error.normalizedWorkspaceRoot,
      };
    case "WorkspaceRootCreateFailedError":
      return {
        failure: "workspace_root_create_failed",
        normalizedCwd: error.normalizedWorkspaceRoot,
      };
    case "WorkspaceRootStatFailedError":
      return {
        failure: "workspace_root_stat_failed",
        normalizedCwd: error.normalizedWorkspaceRoot,
        detail: error.phase,
      };
    case "WorkspaceRootNotDirectoryError":
      return {
        failure: "workspace_root_not_directory",
        normalizedCwd: error.normalizedWorkspaceRoot,
      };
    case "WorkspaceEntriesReadDirectoryError":
      return {
        failure: "directory_list_failed",
        ...(error.cwd !== undefined ? { normalizedCwd: error.cwd } : {}),
        detail: error.message,
      };
    case "WorkspaceSearchIndexCreateFailed":
      return {
        failure: "search_index_create_failed",
        normalizedCwd: error.cwd,
        detail: error.reason,
      };
    case "WorkspaceSearchIndexScanTimedOut":
      return {
        failure: "search_index_scan_timed_out",
        normalizedCwd: error.cwd,
        timeout: error.timeout,
      };
    case "WorkspaceSearchIndexSearchFailed":
      return {
        failure: "search_index_search_failed",
        normalizedCwd: error.cwd,
        detail: error.reason,
      };
    default:
      return unexpectedCompatibilityError(error);
  }
}

function projectFileFailureContext(
  error:
    | WorkspaceFileSystem.WorkspaceFileSystemError
    | WorkspacePaths.WorkspacePathOutsideRootError
    | KnownWorkspaces.UnknownWorkspaceError,
): {
  readonly failure: ProjectFileFailure;
  readonly resolvedPath?: string;
  readonly resolvedWorkspaceRoot?: string;
  readonly operation?: ProjectFileOperation;
  readonly operationPath?: string;
} {
  switch (error._tag) {
    case "WorkspacePathOutsideRootError":
    case "UnknownWorkspaceError":
      return { failure: "workspace_path_outside_root" };
    case "WorkspaceFileSystemOperationError":
      return {
        failure: "operation_failed",
        resolvedPath: error.resolvedPath,
        operation: error.operation,
        operationPath: error.operationPath,
      };
    case "WorkspaceFilePathEscapeError":
      return {
        failure: "resolved_path_outside_root",
        resolvedPath: error.resolvedPath,
        resolvedWorkspaceRoot: error.resolvedWorkspaceRoot,
      };
    case "WorkspacePathNotFileError":
      return { failure: "path_not_file", resolvedPath: error.resolvedPath };
    case "WorkspaceBinaryFileError":
      return { failure: "binary_file", resolvedPath: error.resolvedPath };
    case "WorkspacePathExistsError":
      return { failure: "path_exists", resolvedPath: error.resolvedPath };
    case "WorkspaceFileChangedError":
      return { failure: "file_changed", resolvedPath: error.resolvedPath };
    default:
      return unexpectedCompatibilityError(error);
  }
}

/** Project calls of the app. `ws.ts` joins them with the calls of the other features. */
export const makeProjectRpcHandlers = Effect.gen(function* () {
  const projectService = yield* ProjectService.ProjectService;
  const managedFolders = yield* ManagedProjectFolders.ManagedProjectFolders;
  const voiceKeys = yield* VoiceKeyStore.VoiceKeyStore;
  const projectCloneTracker = yield* ProjectCloneTracker.ProjectCloneTracker;
  const repositoryIdentityResolver = yield* RepositoryIdentityResolver.RepositoryIdentityResolver;
  const projectEnrichment = yield* ProjectEnrichmentService.ProjectEnrichmentService;
  const vcsStatusBroadcaster = yield* VcsStatusBroadcaster.VcsStatusBroadcaster;
  const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
  const hostEnvironment = yield* HostProcess.Environment;
  const corePath = yield* Path.Path;
  // The unpacked core skills the desktop ships. Null in dev builds and tests.
  const coreSkillsDir = Effect.sync(() => {
    const pluginDir = hostEnvironment.LEONIDAS_CORE_SKILLS_PLUGIN_DIR?.trim();
    return pluginDir ? corePath.join(pluginDir, "skills") : null;
  });
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const startup = yield* ServerRuntimeStartup.ServerRuntimeStartup;
  const workspaceEntries = yield* WorkspaceEntries.WorkspaceEntries;
  const workspaceFileSystem = yield* WorkspaceFileSystem.WorkspaceFileSystem;
  const taskBoard = yield* TaskBoardService.TaskBoardService;
  const allTaskBoardProjects = readTaskBoardProjects(projectService);
  const promptPrediction = yield* PromptPrediction.PromptPrediction;
  const promptSuggestion = PromptSuggestion.make(
    yield* TextGeneration.TextGeneration,
    serverSettings,
  );
  const skillPick = SkillPick.make(yield* TextGeneration.TextGeneration, serverSettings, {
    groqKey: voiceKeys.get,
  });
  const refreshGitStatus = (cwd: string) =>
    VcsStatusBroadcaster.refreshStatusInBackground(vcsStatusBroadcaster, cwd);
  const mutateProject = Effect.fn("ws.projects.mutate")(function* (mutation: ProjectMutation) {
    const result = yield* projectMutationOperation(projectService, mutation);
    if (mutation.type === "project.delete") yield* projectCloneTracker.discard(mutation.projectId);
    return result;
  });

  const handlers: FeatureRpcHandlers<
    `projects.${string}` | `projectClone.${string}` | "subscribeProjectClones"
  > = {
    [WS_METHODS.projectCloneStart]: (input) =>
      projectCloneTracker.start(input, {
        createProject: (project) =>
          projectService
            .create({
              commandId: CommandId.make(`project-clone-create:${project.projectId}`),
              projectId: project.projectId,
              title: project.title,
              workspaceRoot: project.workspaceRoot,
              createWorkspaceRootIfMissing: true,
            })
            .pipe(
              Effect.asVoid,
              Effect.mapError(
                (cause) =>
                  new OrchestrationDispatchCommandError({
                    message: "Failed to create clone project.",
                    cause,
                  }),
              ),
            ),
        onCloned: (project) =>
          repositoryIdentityResolver.resolve(project.workspaceRoot, { refresh: true }).pipe(
            Effect.andThen(
              projectService.update({
                commandId: CommandId.make(`project-clone-done:${project.projectId}`),
                projectId: project.projectId,
              }),
            ),
            Effect.andThen(refreshGitStatus(project.workspaceRoot)),
            // The folder was empty when the project was created, so the cached
            // enrichment says "no repository" and clients cannot group it yet.
            Effect.andThen(projectEnrichment.invalidate([project.workspaceRoot])),
            Effect.andThen(projectEnrichment.request(project.workspaceRoot)),
            Effect.ignoreCause({ log: true }),
          ),
      }),
    [WS_METHODS.projectsEnsureScratch]: () =>
      managedFolders.ensureScratchProject.pipe(
        Effect.mapError(
          (cause) => new OrchestrationDispatchCommandError({ message: cause.message, cause }),
        ),
      ),
    [WS_METHODS.projectsCreateNew]: (input) =>
      managedFolders
        .createNamedProject(input)
        .pipe(
          Effect.mapError(
            (cause) => new OrchestrationDispatchCommandError({ message: cause.message, cause }),
          ),
        ),
    [WS_METHODS.projectCloneCancel]: (input) =>
      projectCloneTracker.cancel(input.projectId).pipe(Effect.map((applied) => ({ applied }))),
    [WS_METHODS.projectCloneRetry]: (input) =>
      projectCloneTracker.retry(input.projectId).pipe(Effect.map((applied) => ({ applied }))),
    [WS_METHODS.subscribeProjectClones]: () => projectCloneTracker.stream,
    [WS_METHODS.projectsSearchEntries]: (input) =>
      workspaceEntries.search(input).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectSearchEntriesError({
              cwd: input.cwd,
              queryLength: input.query.length,
              limit: input.limit,
              ...projectEntriesFailureContext(cause),
              cause,
            }),
        ),
      ),
    [WS_METHODS.projectsSearchContents]: (input) =>
      workspaceEntries.searchContents(input).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectSearchContentsError({
              cwd: input.cwd,
              queryLength: input.query.length,
              limit: input.limit,
              ...projectEntriesFailureContext(cause),
              cause,
            }),
        ),
      ),
    [WS_METHODS.projectsListEntries]: (input) =>
      workspaceEntries.list(input).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectListEntriesError({
              ...input,
              ...projectEntriesFailureContext(cause),
              cause,
            }),
        ),
      ),
    [WS_METHODS.projectsListIgnoredFiles]: (input) =>
      workspaceEntries.listIgnoredFiles(input).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectListEntriesError({
              ...input,
              ...projectEntriesFailureContext(cause),
              cause,
            }),
        ),
      ),
    [WS_METHODS.projectsPromptCandidates]: (input) => promptPrediction.candidates(input.cwd),
    [WS_METHODS.projectsPredictPrompt]: (input) => promptSuggestion.predict(input),
    [WS_METHODS.projectsPickSkills]: (input) => skillPick.pick(input),
    [WS_METHODS.projectsCancelPromptPrediction]: (input) =>
      promptSuggestion.cancel(input.sessionId),
    [WS_METHODS.projectsReadSkill]: Effect.fn("ws.projects.readSkill")(function* (input) {
      const { skill } = input;
      const empty = { text: null, library: null, needs: [], missing: {} };
      // Only a listed skill, under a known root, may be read; anything else gets an empty page.
      const providers = yield* providerRegistry.getProviders;
      const listed = providers.flatMap((provider) => [
        ...provider.skills,
        ...(provider.workspaceSnapshots ?? []).flatMap((snapshot) => snapshot.skills),
      ]);
      if (skill && !isListedSkillFile(skill.path, listed)) return empty;
      const projects = yield* allTaskBoardProjects.pipe(Effect.orElseSucceed(() => []));
      const { workspaces } = yield* taskBoard.workspaces(projects);
      const roots = [
        ...projects.map((project) => project.workspaceRoot),
        ...workspaces.map((workspace) => workspace.root),
      ];
      if (!isSkillRoot(input.cwd, roots, listed)) return empty;
      const detail = yield* Effect.tryPromise(() => readSkillDetail(input.cwd, skill)).pipe(
        Effect.orElseSucceed(() => ({ text: null, library: null, needs: [], missing: {} })),
      );
      const sourceDir = yield* coreSkillsDir;
      if (sourceDir === null) return detail;
      if (skill) {
        const update = yield* readCoreSkillUpdate({ sourceDir, skillFile: skill.path }).pipe(
          Effect.orElseSucceed(() => null),
        );
        return {
          ...detail,
          core: update ? { kind: update.kind, text: update.coreText, hash: update.coreHash } : null,
        };
      }
      const named = new Map(listed.map((entry) => [entry.path, entry.name] as const));
      const found = yield* Effect.forEach(
        [...named],
        ([skillFile, name]) =>
          readCoreSkillUpdate({ sourceDir, skillFile }).pipe(
            Effect.map((update) =>
              update?.kind === "update" ? ([name, update.coreHash] as const) : null,
            ),
            Effect.orElseSucceed(() => null),
          ),
        { concurrency: 8 },
      );
      return {
        ...detail,
        updates: Object.fromEntries(found.filter((entry) => entry !== null)),
      };
    }),
    [WS_METHODS.projectsTakeCoreSkill]: Effect.fn("ws.projects.takeCoreSkill")(function* (input) {
      const providers = yield* providerRegistry.getProviders;
      const listed = providers.flatMap((provider) => [
        ...provider.skills,
        ...(provider.workspaceSnapshots ?? []).flatMap((snapshot) => snapshot.skills),
      ]);
      const sourceDir = yield* coreSkillsDir;
      if (sourceDir === null || !isListedSkillFile(input.skill.path, listed)) {
        return yield* new InstructionFileError({ message: "This skill cannot be updated." });
      }
      const backup = yield* takeCoreSkill({ sourceDir, skillFile: input.skill.path }).pipe(
        Effect.mapError(
          (cause) => new InstructionFileError({ message: "The skill was not updated.", cause }),
        ),
      );
      return { backup };
    }),
    [WS_METHODS.projectsReadFile]: (input) =>
      workspaceFileSystem.readFile(input).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectReadFileError({
              ...input,
              ...projectFileFailureContext(cause),
              cause,
            }),
        ),
      ),
    [WS_METHODS.projectsWriteFile]: (input) =>
      workspaceFileSystem.writeFile(input).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectWriteFileError({
              cwd: input.cwd,
              relativePath: input.relativePath,
              ...projectFileFailureContext(cause),
              cause,
            }),
        ),
      ),
    [WS_METHODS.projectsRenameFile]: (input) =>
      workspaceFileSystem.renameFile(input).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectWriteFileError({
              cwd: input.cwd,
              relativePath: input.relativePath,
              ...projectFileFailureContext(cause),
              cause,
            }),
        ),
      ),
    [WS_METHODS.projectsMutate]: (mutation) =>
      startup.enqueueCommand(mutateProject(mutation)).pipe(
        Effect.mapError(
          (cause) =>
            new ProjectMutationError({
              commandId: mutation.commandId,
              message: describeProjectMutationFailure(cause),
              cause,
            }),
        ),
      ),
  };
  return handlers;
});
