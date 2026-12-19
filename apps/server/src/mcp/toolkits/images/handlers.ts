// @effect-diagnostics nodeBuiltinImport:off
import * as Effect from "effect/Effect";
import * as NodeCrypto from "node:crypto";
import * as NodePath from "node:path";
import * as Stream from "effect/Stream";
import * as Option from "effect/Option";
import { OrchestratorMcpFailure, type ImagesGenerateInput } from "@t3tools/contracts";
import * as ImageService from "#server/images/ImageService.ts";
import { IMAGES_FOLDER, readStoredImages } from "#server/images/recipe.ts";
import * as ProjectService from "#server/project/ProjectService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { readCaller, resolveProjectId } from "../../threadAccess.ts";
import { ImagesToolkit } from "./tools.ts";

// Consent expires when the server restarts or the bounded session cache evicts it.
const approvedChats = new Set<string>();

const project = Effect.fn("ImagesMcp.project")(function* (
  id: Parameters<typeof resolveProjectId>[1],
) {
  const context = yield* readCaller();
  const projects = yield* ProjectService.ProjectService;
  const projectId = yield* resolveProjectId(context, id);
  const target = yield* projects.getById(projectId).pipe(
    Effect.mapError(
      () =>
        new OrchestratorMcpFailure({
          code: "orchestration_error",
          message: "Could not read the image project.",
        }),
    ),
  );
  if (Option.isNone(target))
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "The image project was not found.",
    });
  return target.value;
});

const imageFailure = (error: { readonly detail?: string | undefined }) =>
  new OrchestratorMcpFailure({
    code: "orchestration_error",
    message: error.detail ?? "The image operation failed.",
  });

const readProjectState = Effect.fn("ImagesMcp.readProjectState")(function* (
  target: Parameters<ImageService.ImageService["Service"]["subscribe"]>[0],
) {
  const images = yield* ImageService.ImageService;
  const result = yield* images
    .subscribe(target)
    .pipe(Stream.runHead, Effect.mapError(imageFailure));
  if (Option.isNone(result))
    return yield* new OrchestratorMcpFailure({
      code: "orchestration_error",
      message: "Image status is unavailable.",
    });
  return result.value;
});

const requireImageApproval = Effect.fn("ImagesMcp.requireImageApproval")(function* (input: {
  readonly userApproved?: boolean | undefined;
}) {
  const caller = yield* readCaller();
  const chatKey = caller.caller?.id ?? caller.scope.requestNamespace;
  const images = yield* ImageService.ImageService;
  const approval = yield* images.agentApproval().pipe(Effect.mapError(imageFailure));
  if (approval.required && !approvedChats.has(chatKey) && input.userApproved !== true) {
    yield* images.agentApproval(true).pipe(Effect.mapError(imageFailure));
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: approval.seen
        ? "Ask the user to allow image generation for this chat. Set userApproved only after approval."
        : "Ask the user to allow image generation for this chat. Also ask if they want to stop being asked. Set userApproved only after approval, and turnOffApproval only if they want no more questions.",
    });
  }
  return chatKey;
});

const recordImageApproval = Effect.fn("ImagesMcp.recordImageApproval")(function* (
  chatKey: string,
  input: {
    readonly userApproved?: boolean | undefined;
    readonly turnOffApproval?: boolean | undefined;
  },
) {
  if (input.userApproved === true && input.turnOffApproval === true) {
    const images = yield* ImageService.ImageService;
    yield* images.setAgentApproval({ required: false }).pipe(Effect.mapError(imageFailure));
  }
  if (approvedChats.size >= 256) approvedChats.delete(approvedChats.values().next().value!);
  approvedChats.add(chatKey);
});

const hashRequestId = (chatKey: string, clientRequestId: string) =>
  NodeCrypto.createHash("sha256")
    .update(`${chatKey.length}:${chatKey}${clientRequestId}`)
    .digest("hex");

// An edit is a generate that names a reference image, so both tools share this handler.
type GenerateParams = Omit<
  ImagesGenerateInput,
  "projectId" | "modelIds" | "count" | "clientRequestId"
> & {
  readonly projectId?: Parameters<typeof project>[0];
  readonly modelIds?: ImagesGenerateInput["modelIds"] | undefined;
  readonly count?: number | undefined;
  readonly clientRequestId: string;
  readonly userApproved?: boolean | undefined;
  readonly turnOffApproval?: boolean | undefined;
};

const generateImage = Effect.fn("ImagesMcp.generateImage")(function* (input: GenerateParams) {
  const chatKey = yield* requireImageApproval(input);
  const target = yield* project(input.projectId);
  const state = yield* readProjectState(target);
  const modelIds = input.modelIds ?? state.setup?.installedModelIds?.slice(0, 1) ?? [];
  if (!modelIds.length)
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "Set up a local image model in Images before generation.",
    });
  yield* recordImageApproval(chatKey, input);
  return yield* (yield* ImageService.ImageService)
    .generate(target, {
      ...input,
      clientRequestId: hashRequestId(chatKey, input.clientRequestId),
      projectId: target.id,
      modelIds,
      count: input.count ?? 1,
    })
    .pipe(Effect.mapError(imageFailure));
});

export const layer = McpToolAccess.toLayer(ImagesToolkit, {
  leo_images_status: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const target = yield* project(input?.projectId);
      const state = yield* readProjectState(target);
      const offset = input.offset ?? 0;
      const matches = state.items.filter((item) => !input.jobId || item.jobId === input.jobId);
      return {
        ...state,
        nextOffset: matches.length > offset + 20 ? offset + 20 : null,
        items: matches
          .slice(offset, offset + 20)
          .map((item) => ({ ...item, prompt: item.prompt.slice(0, 200) })),
      };
    }),
  ),
  leo_images_library: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const target = yield* project(input?.projectId);
      const state = yield* readProjectState(target);
      const stored = yield* Effect.promise(() =>
        readStoredImages(NodePath.join(target.workspaceRoot, IMAGES_FOLDER), 200),
      );
      const recipeByFile = new Map<string, (typeof stored)[number]>(
        stored.map((entry) => [`${IMAGES_FOLDER}/${entry.recipe.file}`, entry] as const),
      );
      const seenFiles = new Set<string>();
      const combined = [
        ...state.items
          .filter(
            (item): item is typeof item & { readonly file: string } =>
              item.status === "done" && item.file !== null,
          )
          .map((item) => {
            seenFiles.add(item.file);
            const disk = recipeByFile.get(item.file);
            return {
              id: item.id,
              file: item.file,
              prompt: item.prompt.slice(0, 400),
              modelId: item.modelId,
              modelLabel: item.modelLabel,
              seed: item.seed,
              kept: item.kept,
              width: item.width ?? 1024,
              height: item.height ?? 1024,
              createdAt: item.createdAt,
              seconds: item.seconds,
              ...(disk ? { source: disk.recipe.source, settings: disk.recipe.settings } : {}),
            };
          }),
        ...stored
          .filter((entry) => !seenFiles.has(`${IMAGES_FOLDER}/${entry.recipe.file}`))
          .map((entry) => ({
            id: `disk-${entry.name}`,
            file: `${IMAGES_FOLDER}/${entry.recipe.file}`,
            prompt: entry.recipe.prompt.slice(0, 400),
            modelId: entry.recipe.modelId,
            modelLabel: entry.recipe.modelLabel,
            seed: entry.recipe.seed,
            kept: entry.kept,
            width:
              typeof entry.recipe.settings.width === "number" ? entry.recipe.settings.width : 1024,
            height:
              typeof entry.recipe.settings.height === "number"
                ? entry.recipe.settings.height
                : 1024,
            createdAt: Date.parse(entry.recipe.createdAt) || 0,
            seconds: entry.recipe.seconds,
            source: entry.recipe.source,
            settings: entry.recipe.settings,
          })),
      ];
      const needle = input.query?.trim().toLowerCase() ?? "";
      const matches = combined.filter((item) => {
        if (input.keptOnly === true && !item.kept) return false;
        if (input.modelId && item.modelId !== input.modelId) return false;
        if (!needle) return true;
        return (
          item.prompt.toLowerCase().includes(needle) ||
          item.modelId.toLowerCase().includes(needle) ||
          item.modelLabel.toLowerCase().includes(needle) ||
          item.file.toLowerCase().includes(needle)
        );
      });
      const offset = input.offset ?? 0;
      const limit = input.limit ?? 20;
      return {
        workspaceRoot: state.workspaceRoot,
        imagesFolder: state.imagesFolder,
        total: matches.length,
        nextOffset: matches.length > offset + limit ? offset + limit : null,
        items: matches.slice(offset, offset + limit),
      };
    }),
  ),
  leo_images_generate: McpToolAccess.writes(generateImage),
  leo_images_edit: McpToolAccess.writes(generateImage),
  leo_images_upscale: McpToolAccess.writes((input) =>
    generateImage({ ...input, prompt: "Upscale 2x", modelIds: ["upscale"], count: 1 }),
  ),
  leo_images_expand: McpToolAccess.writes((input) =>
    generateImage({ ...input, modelIds: ["flux2klein"], count: 1 }),
  ),
  leo_images_compare: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const chatKey = yield* requireImageApproval(input);
      const target = yield* project(input.projectId);
      const state = yield* readProjectState(target);
      const modelIds = input.modelIds ?? state.setup?.installedModelIds ?? [];
      if (modelIds.length < 2)
        return yield* new OrchestratorMcpFailure({
          code: "invalid_request",
          message: "Pass at least 2 modelIds to compare, or install a second model first.",
        });
      yield* recordImageApproval(chatKey, input);
      const result = yield* (yield* ImageService.ImageService)
        .generate(target, {
          ...input,
          clientRequestId: hashRequestId(chatKey, input.clientRequestId),
          projectId: target.id,
          modelIds,
          count: input.count ?? 1,
        })
        .pipe(Effect.mapError(imageFailure));
      return { ...result, modelIds };
    }),
  ),
  leo_images_install: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      // A model download is many GB: it always needs a yes, even when image approval is off.
      if (input.userApproved !== true) {
        return yield* new OrchestratorMcpFailure({
          code: "invalid_request",
          message:
            "Ask the user before you install an image model. Set userApproved only after they agree.",
        });
      }
      const chatKey = yield* requireImageApproval(input);
      const target = yield* project(input.projectId);
      const state = yield* readProjectState(target);
      if (state.setup?.installedModelIds?.includes(input.modelId)) {
        yield* recordImageApproval(chatKey, input);
        return { ...state.setup, alreadyInstalled: true };
      }
      const folder = input.folder ?? state.setup?.folder;
      if (!folder)
        return yield* new OrchestratorMcpFailure({
          code: "invalid_request",
          message: "Choose an installation folder first.",
        });
      const setupState = yield* (yield* ImageService.ImageService)
        .setup({
          folder,
          modelId: input.modelId,
          ...(input.existingFolders ? { existingFolders: input.existingFolders } : {}),
        })
        .pipe(Effect.mapError(imageFailure));
      yield* recordImageApproval(chatKey, input);
      return { ...setupState, alreadyInstalled: false };
    }),
  ),
  leo_images_cancel: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      return yield* (yield* ImageService.ImageService)
        .cancel(input)
        .pipe(Effect.mapError(imageFailure));
    }),
  ),
});
