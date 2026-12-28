import { ImagesError, type Project, type ProjectId, WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as HardwareWatch from "../hardwareWatch/HardwareWatch.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as ImageService from "./ImageService.ts";
import type { FeatureRpcHandlers } from "../wsRpcHandlers.ts";

/** Image calls of the app. `ws.ts` joins them with the calls of the other features. */
export const makeImageRpcHandlers = Effect.gen(function* () {
  const projectService = yield* ProjectService.ProjectService;
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const hardwareWatch = yield* HardwareWatch.HardwareWatch;
  const images = yield* ImageService.ImageService;
  const imageTextGeneration = yield* TextGeneration.TextGeneration;
  const withImagesProject = Effect.fn("images.withProject")(function* <A, E, R>(
    projectId: ProjectId,
    use: (project: Project) => Effect.Effect<A, E, R>,
  ) {
    const project = yield* projectService
      .getById(projectId)
      .pipe(
        Effect.mapError(
          (cause) => new ImagesError({ reason: "project_not_found", detail: String(cause) }),
        ),
      );
    if (Option.isNone(project)) {
      return yield* new ImagesError({ reason: "project_not_found", detail: projectId });
    }
    return yield* use(project.value);
  });

  const handlers: FeatureRpcHandlers<`images.${string}`> = {
    [WS_METHODS.imagesSubscribe]: (input) =>
      Stream.unwrap(
        withImagesProject(input.projectId, (project) => Effect.succeed(images.subscribe(project))),
      ),
    [WS_METHODS.imagesGenerate]: (input) =>
      withImagesProject(input.projectId, (project) => images.generate(project, input)),
    [WS_METHODS.imagesImportReference]: (input) =>
      withImagesProject(input.projectId, (project) => images.importReference(project, input)),
    [WS_METHODS.imagesDelete]: (input) =>
      withImagesProject(input.projectId, (project) => images.remove(project, input)),
    [WS_METHODS.imagesSetRetention]: (input) => images.setRetention(input),
    [WS_METHODS.imagesGetAgentApproval]: () => images.agentApproval(),
    [WS_METHODS.imagesSetAgentApproval]: (input) => images.setAgentApproval(input),
    [WS_METHODS.imagesSetCloud]: (input) => images.setCloud(input),
    [WS_METHODS.imagesImprovePrompt]: (input) =>
      withImagesProject(input.projectId, () =>
        Effect.gen(function* () {
          const settings = yield* serverSettings.getSettings.pipe(
            Effect.mapError(
              () =>
                new ImagesError({
                  reason: "invalid_input",
                  detail: "Could not read the selected AI account.",
                }),
            ),
          );
          const fileSystem = yield* FileSystem.FileSystem;
          const cwd = yield* fileSystem
            .makeTempDirectoryScoped({ prefix: "leonidas-image-prompt-" })
            .pipe(
              Effect.mapError(
                () =>
                  new ImagesError({
                    reason: "storage",
                    detail: "Could not prepare prompt improvement.",
                  }),
              ),
            );
          if (!imageTextGeneration.improveImagePrompt)
            return yield* new ImagesError({
              reason: "invalid_input",
              detail: "Choose an AI account in Settings to improve prompts.",
            });
          return yield* imageTextGeneration
            .improveImagePrompt({
              cwd,
              prompt: input.prompt,
              modelSelection: settings.textGenerationModelSelection,
            })
            .pipe(
              Effect.timeout("60 seconds"),
              Effect.mapError(
                () =>
                  new ImagesError({
                    reason: "invalid_input",
                    detail:
                      "Could not improve the prompt. Check your AI account in Settings and try again.",
                  }),
              ),
            );
        }).pipe(Effect.scoped),
      ),
    [WS_METHODS.imagesCancel]: (input) => images.cancel(input),
    [WS_METHODS.imagesKeep]: (input) =>
      withImagesProject(input.projectId, (project) => images.keep(project, input)),
    [WS_METHODS.imagesRetry]: (input) =>
      withImagesProject(input.projectId, (project) => images.retry(project, input)),
    [WS_METHODS.imagesSetBaseUrl]: (input) => images.setBaseUrl(input),
    [WS_METHODS.imagesSetup]: (input) =>
      images.setup(input).pipe(Effect.provideService(HardwareWatch.HardwareWatch, hardwareWatch)),
  };
  return handlers;
});
