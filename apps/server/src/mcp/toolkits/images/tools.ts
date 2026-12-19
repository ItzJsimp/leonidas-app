import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";
import {
  ImageExpand,
  ImageInstallModelId,
  ImagesCancelInput,
  ImagesGenerateInput,
  ImagesState,
  ImagesGenerateResult,
  ImagesSetupInput,
  ImagesSetupState,
  OrchestratorMcpFailure,
  ProjectId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import * as HardwareWatch from "#server/hardwareWatch/HardwareWatch.ts";
import * as ImageService from "#server/images/ImageService.ts";
import * as ProjectService from "#server/project/ProjectService.ts";
import * as ThreadManagement from "#server/orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const common = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ImageService.ImageService,
    ProjectService.ProjectService,
    ThreadManagement.ThreadManagementService,
  ],
};

const ClientRequestId = Schema.String.pipe(
  Schema.check(Schema.isMinLength(1), Schema.isMaxLength(128)),
);

const LibraryItem = Schema.Struct({
  id: Schema.String,
  file: Schema.String,
  prompt: Schema.String,
  modelId: Schema.String,
  modelLabel: Schema.String,
  seed: Schema.Number,
  kept: Schema.Boolean,
  width: Schema.Number,
  height: Schema.Number,
  createdAt: Schema.Number,
  seconds: Schema.NullOr(Schema.Number),
  source: Schema.optional(Schema.String),
  settings: Schema.optional(
    Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Number])),
  ),
});

export const ImagesToolkit = Toolkit.make(
  Tool.make("leo_images_status", {
    ...common,
    description:
      "Read image readiness, models, spend caps and recent jobs. Use jobId to follow a submitted job. Output files are relative to workspaceRoot.",
    parameters: Schema.Struct({
      projectId: Schema.optional(ProjectId),
      jobId: Schema.optional(Schema.String),
      offset: Schema.optional(
        Schema.Number.pipe(
          Schema.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 100000 })),
        ),
      ),
    }),
    success: Schema.Struct({ ...ImagesState.fields, nextOffset: Schema.NullOr(Schema.Number) }),
  }).annotate(Tool.Readonly, true),
  Tool.make("leo_images_library", {
    ...common,
    description:
      "Search past generated images and their recipes in this project by prompt text, modelId, or keptOnly.",
    parameters: Schema.Struct({
      projectId: Schema.optional(ProjectId),
      query: Schema.optional(Schema.String),
      modelId: Schema.optional(Schema.String),
      keptOnly: Schema.optional(Schema.Boolean),
      limit: Schema.optional(
        Schema.Number.pipe(
          Schema.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 50 })),
        ),
      ),
      offset: Schema.optional(
        Schema.Number.pipe(
          Schema.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: 100000 })),
        ),
      ),
    }),
    success: Schema.Struct({
      workspaceRoot: Schema.String,
      imagesFolder: Schema.String,
      total: Schema.Number,
      nextOffset: Schema.NullOr(Schema.Number),
      items: Schema.Array(LibraryItem),
    }),
  }).annotate(Tool.Readonly, true),
  Tool.make("leo_images_generate", {
    ...common,
    description:
      "Generate a requested image. Read status first. When the tool asks, ask the user once per chat, then set userApproved. Pass a stable clientRequestId, reused only for retries. Follow jobId with status and display the output image.",
    parameters: Schema.Struct({
      ...ImagesGenerateInput.fields,
      projectId: Schema.optional(ProjectId),
      modelIds: Schema.optional(ImagesGenerateInput.fields.modelIds),
      count: Schema.optional(ImagesGenerateInput.fields.count),
      clientRequestId: ClientRequestId,
      userApproved: Schema.optional(Schema.Boolean),
      turnOffApproval: Schema.optional(Schema.Boolean),
    }),
    success: ImagesGenerateResult,
  }),
  Tool.make("leo_images_edit", {
    ...common,
    description:
      "Edit a past image from the library. Pass its id as referenceItemId and the change as prompt. maskPng limits the edit. Same approval rule as leo_images_generate.",
    parameters: Schema.Struct({
      ...ImagesGenerateInput.fields,
      projectId: Schema.optional(ProjectId),
      referenceItemId: TrimmedNonEmptyString,
      modelIds: Schema.optional(ImagesGenerateInput.fields.modelIds),
      count: Schema.optional(ImagesGenerateInput.fields.count),
      clientRequestId: ClientRequestId,
      userApproved: Schema.optional(Schema.Boolean),
      turnOffApproval: Schema.optional(Schema.Boolean),
    }),
    success: ImagesGenerateResult,
  }),
  Tool.make("leo_images_upscale", {
    ...common,
    description:
      "Upscale a library image 2x with the local upscale model. Pass its id as referenceItemId. The source must be 2048 pixels or smaller on each side. Same approval rule as leo_images_generate.",
    parameters: Schema.Struct({
      projectId: Schema.optional(ProjectId),
      referenceItemId: TrimmedNonEmptyString,
      clientRequestId: ClientRequestId,
      userApproved: Schema.optional(Schema.Boolean),
      turnOffApproval: Schema.optional(Schema.Boolean),
    }),
    success: ImagesGenerateResult,
  }),
  Tool.make("leo_images_expand", {
    ...common,
    description:
      "Expand a library image past its edges with FLUX.2 klein. Pass its id as referenceItemId, pixels to add per side in expand (multiples of 64), and prompt for what to draw in the new area. The result can be 2048 pixels per side at most. Same approval rule as leo_images_generate.",
    parameters: Schema.Struct({
      projectId: Schema.optional(ProjectId),
      referenceItemId: TrimmedNonEmptyString,
      expand: ImageExpand,
      prompt: ImagesGenerateInput.fields.prompt,
      clientRequestId: ClientRequestId,
      userApproved: Schema.optional(Schema.Boolean),
      turnOffApproval: Schema.optional(Schema.Boolean),
    }),
    success: ImagesGenerateResult,
  }),
  Tool.make("leo_images_compare", {
    ...common,
    description:
      "Compare two or more models on the same prompt and seed. Follow the same approval rule and spend caps as leo_images_generate.",
    parameters: Schema.Struct({
      projectId: Schema.optional(ProjectId),
      prompt: ImagesGenerateInput.fields.prompt,
      modelIds: Schema.optional(
        Schema.Array(TrimmedNonEmptyString).check(Schema.isMinLength(2), Schema.isMaxLength(8)),
      ),
      seed: Schema.optional(ImagesGenerateInput.fields.seed),
      width: Schema.optional(ImagesGenerateInput.fields.width),
      height: Schema.optional(ImagesGenerateInput.fields.height),
      count: Schema.optional(ImagesGenerateInput.fields.count),
      clientRequestId: ClientRequestId,
      userApproved: Schema.optional(Schema.Boolean),
      turnOffApproval: Schema.optional(Schema.Boolean),
    }),
    success: Schema.Struct({
      ...ImagesGenerateResult.fields,
      modelIds: Schema.Array(Schema.String),
    }),
  }),
  Tool.make("leo_images_install", {
    ...common,
    dependencies: [...common.dependencies, HardwareWatch.HardwareWatch],
    description:
      "Install a local image model. Ask the user for approval before installing, then set userApproved. Pass folder only to override the configured folder.",
    parameters: Schema.Struct({
      projectId: Schema.optional(ProjectId),
      modelId: ImageInstallModelId,
      folder: Schema.optional(ImagesSetupInput.fields.folder),
      existingFolders: ImagesSetupInput.fields.existingFolders,
      userApproved: Schema.optional(Schema.Boolean),
      turnOffApproval: Schema.optional(Schema.Boolean),
    }),
    success: Schema.Struct({
      ...ImagesSetupState.fields,
      alreadyInstalled: Schema.Boolean,
    }),
  }),
  Tool.make("leo_images_cancel", {
    ...common,
    description:
      "Cancel the job named by jobId. Use stopRunning to stop it if running. Omit jobId only when the user requests cancellation of all image jobs.",
    parameters: ImagesCancelInput,
    success: Schema.Struct({ cancelled: Schema.Number }),
  }),
);
