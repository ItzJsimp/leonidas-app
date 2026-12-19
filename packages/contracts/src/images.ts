import * as Schema from "effect/Schema";

import { NonNegativeInt, PositiveInt, ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** Most images one Generate press may queue per model. */
export const IMAGES_MAX_VARIATIONS = 12;
const IMAGES_PROMPT_MAX_LENGTH = 4000;

/** Where an image engine lives. Slice 1 has one source: a ComfyUI server the user runs. */
export const ImageSourceId = Schema.Literals(["comfyui", "openrouter"]);
export type ImageSourceId = typeof ImageSourceId.Type;

/** "check" means the licence is not verified yet. The panel never claims "yes" for it. */
export const ImageCommercialUse = Schema.Literals(["yes", "no", "check"]);
export type ImageCommercialUse = typeof ImageCommercialUse.Type;

export const ImageModel = Schema.Struct({
  id: TrimmedNonEmptyString,
  sourceId: ImageSourceId,
  label: Schema.String,
  /** Disk size of the model files, in words, for example "7.8 GB". */
  sizeLabel: Schema.String,
  /** Typical time for one 1024 px image on a 12 GB card. */
  typicalSeconds: NonNegativeInt,
  licence: Schema.String,
  commercialUse: ImageCommercialUse,
  /** Estimated price of one image in US dollars. Only paid cloud models have it. */
  priceUsd: Schema.optional(Schema.Number),
});
export type ImageModel = typeof ImageModel.Type;

export const ImageItemStatus = Schema.Literals([
  "waiting",
  "running",
  "done",
  "error",
  "cancelled",
]);
export type ImageItemStatus = typeof ImageItemStatus.Type;

/** One image in the queue or the grid. */
export const ImageItem = Schema.Struct({
  completedSteps: Schema.optional(NonNegativeInt),
  totalSteps: Schema.optional(PositiveInt),
  width: Schema.optional(PositiveInt),
  height: Schema.optional(PositiveInt),
  id: TrimmedNonEmptyString,
  jobId: TrimmedNonEmptyString,
  prompt: Schema.String,
  modelId: Schema.String,
  modelLabel: Schema.String,
  seed: NonNegativeInt,
  status: ImageItemStatus,
  createdAt: NonNegativeInt,
  /** Set while the image runs. The panel counts the elapsed seconds from it. */
  startedAt: Schema.NullOr(NonNegativeInt),
  seconds: Schema.NullOr(Schema.Number),
  /** Path of the PNG, relative to the project folder. Null until the image is done. */
  file: Schema.NullOr(Schema.String),
  kept: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
});
export type ImageItem = typeof ImageItem.Type;

export const ImageSourceStatus = Schema.Struct({
  sourceId: ImageSourceId,
  label: Schema.String,
  baseUrl: Schema.String,
  online: Schema.Boolean,
  /** True when ComfyUI did not answer in time while our own image runs. It is busy, not gone. */
  busy: Schema.Boolean,
  /** Plain words about the problem when the source is offline. */
  message: Schema.NullOr(Schema.String),
});
export type ImageSourceStatus = typeof ImageSourceStatus.Type;

/** The status message before the first connection check answers. */
export const IMAGE_SOURCE_CHECKING = "Checking...";

export const ImagesSetupState = Schema.Struct({
  platform: Schema.optional(Schema.String),
  architecture: Schema.optional(Schema.String),
  modelId: Schema.optional(Schema.String),
  phase: Schema.Literals([
    "not-installed",
    "downloading",
    "extracting",
    "ready",
    "error",
    "cancelled",
  ]),
  received: NonNegativeInt,
  total: NonNegativeInt,
  engineBytes: Schema.optional(NonNegativeInt),
  folder: Schema.String,
  error: Schema.NullOr(Schema.String),
  installedModelIds: Schema.optional(Schema.Array(Schema.String)),
});
export type ImagesSetupState = typeof ImagesSetupState.Type;

export const ImageInstallModelId = Schema.Literals([
  "flux2klein",
  "zimage",
  "qwen",
  "hidream",
  "birefnet",
]);
export type ImageInstallModelId = typeof ImageInstallModelId.Type;

export const ImagesSetupInput = Schema.Struct({
  folder: TrimmedNonEmptyString.check(Schema.isMaxLength(1000)),
  modelId: Schema.optional(ImageInstallModelId),
  existingFolders: Schema.optional(
    Schema.Array(TrimmedNonEmptyString).check(Schema.isMaxLength(8)),
  ),
});
export type ImagesSetupInput = typeof ImagesSetupInput.Type;

/** A new user starts with this monthly cap for paid image sources. */
export const IMAGES_DEFAULT_MONTHLY_CAP_USD = 5;

/** Spend in one calendar window and its cap. A null cap means no limit. */
export const ImageSpendWindow = Schema.Struct({
  spentUsd: Schema.Number,
  capUsd: Schema.NullOr(Schema.Number),
});
export type ImageSpendWindow = typeof ImageSpendWindow.Type;

/** Paid cloud sources: whether the key is saved, and spend against the caps. Day, week (from Monday) and month use the server's local time. */
export const ImagesCloudState = Schema.Struct({
  openrouterConnected: Schema.Boolean,
  day: ImageSpendWindow,
  week: ImageSpendWindow,
  month: ImageSpendWindow,
});
export type ImagesCloudState = typeof ImagesCloudState.Type;

const CapUsd = Schema.NullOr(
  Schema.Number.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(100000)),
);
/** Omit a field to keep it. A null key removes the key. A null cap removes that cap. */
export const ImagesSetCloudInput = Schema.Struct({
  openrouterKey: Schema.optional(
    Schema.NullOr(TrimmedNonEmptyString.check(Schema.isMaxLength(500))),
  ),
  caps: Schema.optional(
    Schema.Struct({
      dayUsd: Schema.optional(CapUsd),
      weekUsd: Schema.optional(CapUsd),
      monthUsd: Schema.optional(CapUsd),
    }),
  ),
});
export type ImagesSetCloudInput = typeof ImagesSetCloudInput.Type;

/** `required` asks before an agent runs an image. `seen` is true after the first agent run asked. */
export const ImagesAgentApproval = Schema.Struct({
  required: Schema.Boolean,
  seen: Schema.Boolean,
});
export type ImagesAgentApproval = typeof ImagesAgentApproval.Type;

export const ImagesState = Schema.Struct({
  cloud: Schema.optional(ImagesCloudState),
  retentionEnabled: Schema.optional(Schema.Boolean),
  agentApproval: Schema.optional(ImagesAgentApproval),
  setup: Schema.optional(ImagesSetupState),
  source: ImageSourceStatus,
  models: Schema.Array(ImageModel),
  /** Newest first. */
  items: Schema.Array(ImageItem),
  /** Server clock when this state was made. The panel uses it to count elapsed seconds on any clock. */
  now: NonNegativeInt,
  /** Absolute project folder. The panel builds image addresses from it. */
  workspaceRoot: Schema.String,
  /** Folder for new images, relative to the project folder. */
  imagesFolder: Schema.String,
});
export type ImagesState = typeof ImagesState.Type;

export const ImagesSubscribeInput = Schema.Struct({ projectId: ProjectId });
export type ImagesSubscribeInput = typeof ImagesSubscribeInput.Type;

/** Pixels to add on each side of a reference image. Each side is a multiple of 64. */
export const ImageExpand = Schema.Struct({
  left: NonNegativeInt.check(Schema.isMultipleOf(64), Schema.isLessThanOrEqualTo(1024)),
  top: NonNegativeInt.check(Schema.isMultipleOf(64), Schema.isLessThanOrEqualTo(1024)),
  right: NonNegativeInt.check(Schema.isMultipleOf(64), Schema.isLessThanOrEqualTo(1024)),
  bottom: NonNegativeInt.check(Schema.isMultipleOf(64), Schema.isLessThanOrEqualTo(1024)),
});
export type ImageExpand = typeof ImageExpand.Type;

export const ImagesGenerateInput = Schema.Struct({
  expand: Schema.optional(ImageExpand),
  maskPng: Schema.optional(
    TrimmedNonEmptyString.check(
      Schema.isMaxLength(349528),
      Schema.isPattern(/^[A-Za-z0-9+/]+={0,2}$/),
    ),
  ),
  referenceItemId: Schema.optional(TrimmedNonEmptyString),
  clientRequestId: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(128))),
  width: Schema.optional(
    PositiveInt.check(Schema.isBetween({ minimum: 256, maximum: 2048 }), Schema.isMultipleOf(64)),
  ),
  height: Schema.optional(
    PositiveInt.check(Schema.isBetween({ minimum: 256, maximum: 2048 }), Schema.isMultipleOf(64)),
  ),
  projectId: ProjectId,
  prompt: TrimmedNonEmptyString.check(Schema.isMaxLength(IMAGES_PROMPT_MAX_LENGTH)),
  modelIds: Schema.Array(TrimmedNonEmptyString).check(Schema.isMinLength(1), Schema.isMaxLength(8)),
  /** First seed. Seed i is seed + i. Null or missing picks a random seed. */
  seed: Schema.optional(Schema.NullOr(NonNegativeInt)),
  count: PositiveInt.check(Schema.isLessThanOrEqualTo(IMAGES_MAX_VARIATIONS)),
});
export type ImagesGenerateInput = typeof ImagesGenerateInput.Type;

export const ImagesGenerateResult = Schema.Struct({
  jobId: Schema.String,
  queued: NonNegativeInt,
});
export type ImagesGenerateResult = typeof ImagesGenerateResult.Type;

export const ImagesCancelInput = Schema.Struct({
  jobId: Schema.optional(TrimmedNonEmptyString),
  /** True also stops the image that runs now. */
  stopRunning: Schema.Boolean,
});
export type ImagesCancelInput = typeof ImagesCancelInput.Type;

export const ImagesKeepInput = Schema.Struct({
  projectId: ProjectId,
  itemId: TrimmedNonEmptyString,
  kept: Schema.Boolean,
});
export type ImagesKeepInput = typeof ImagesKeepInput.Type;

export const ImagesRetryInput = Schema.Struct({
  projectId: ProjectId,
  itemId: TrimmedNonEmptyString,
});
export type ImagesRetryInput = typeof ImagesRetryInput.Type;

export const ImagesImportReferenceInput = Schema.Struct({
  projectId: ProjectId,
  attachmentId: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
});
export type ImagesImportReferenceInput = typeof ImagesImportReferenceInput.Type;

export const ImagesDeleteInput = Schema.Struct({
  projectId: ProjectId,
  itemId: TrimmedNonEmptyString,
});
export type ImagesDeleteInput = typeof ImagesDeleteInput.Type;
export const ImagesRetentionInput = Schema.Struct({ enabled: Schema.Boolean });
export type ImagesRetentionInput = typeof ImagesRetentionInput.Type;
export const ImagesAgentApprovalInput = Schema.Struct({ required: Schema.Boolean });
export type ImagesAgentApprovalInput = typeof ImagesAgentApprovalInput.Type;

export const ImagesSetBaseUrlInput = Schema.Struct({
  baseUrl: TrimmedNonEmptyString.check(Schema.isMaxLength(300)),
});
export type ImagesSetBaseUrlInput = typeof ImagesSetBaseUrlInput.Type;

/*
 * Proposed catalog contract (front end only for now). The web Images page reads these
 * shapes from a mock. The server does not send them yet: see project/images-backend-asks.md.
 */

export const ImageModelInstallState = Schema.Literals([
  "not-installed",
  "installing",
  "ready",
  "broken",
]);
export type ImageModelInstallState = typeof ImageModelInstallState.Type;

/** How a model fits this PC. "runs-slow" means part of the model moves to normal memory. */
export const ImageModelFit = Schema.Literals(["runs-well", "runs-slow", "too-big"]);
export type ImageModelFit = typeof ImageModelFit.Type;

export const ImageNumberRange = Schema.Struct({
  min: Schema.Number,
  max: Schema.Number,
  step: Schema.Number,
});
export type ImageNumberRange = typeof ImageNumberRange.Type;

export const ImageModelDefaults = Schema.Struct({
  steps: PositiveInt,
  guidance: Schema.Number,
  sampler: Schema.String,
  width: PositiveInt,
  height: PositiveInt,
});
export type ImageModelDefaults = typeof ImageModelDefaults.Type;

export const ImageModelFile = Schema.Struct({
  name: Schema.String,
  sizeBytes: NonNegativeInt,
});
export type ImageModelFile = typeof ImageModelFile.Type;

export const ImageCatalogModel = Schema.Struct({
  id: TrimmedNonEmptyString,
  label: Schema.String,
  family: Schema.String,
  sizeBytes: NonNegativeInt,
  files: Schema.Array(ImageModelFile),
  state: ImageModelInstallState,
  /** 0 to 1 while the state is "installing". */
  installProgress: Schema.NullOr(Schema.Number),
  /** Graphics memory the model needs to run fully on the card, in bytes. */
  vramBytes: NonNegativeInt,
  fit: ImageModelFit,
  /** Plain words, for example "Needs about 13 GB. Your card has 12 GB." */
  fitReason: Schema.String,
  /** Average seconds per image from Recipe files on this PC. Null when no image ran yet. */
  measuredSeconds: Schema.NullOr(Schema.Number),
  measuredRuns: NonNegativeInt,
  /** Guess for this PC when no measured value exists. */
  estimatedSeconds: Schema.Number,
  /** Time to load the model before the first image. */
  loadSeconds: Schema.Number,
  licenceName: Schema.String,
  licenceUrl: Schema.NullOr(Schema.String),
  commercialUse: ImageCommercialUse,
  /** Date a person checked the licence on the official model card. Null means not verified. */
  licenceVerifiedOn: Schema.NullOr(Schema.String),
  sourceUrl: Schema.NullOr(Schema.String),
  /** True for models we did not test in Leonidas yet. */
  candidate: Schema.Boolean,
  tags: Schema.Array(Schema.String),
  speedTier: Schema.Literals(["fast", "medium", "slow"]),
  defaults: ImageModelDefaults,
  ranges: Schema.Struct({ steps: ImageNumberRange, guidance: ImageNumberRange }),
  samplers: Schema.Array(Schema.String),
  /** True for a paid model that runs in the cloud. It needs a key, not an install. */
  cloud: Schema.optional(Schema.Boolean),
  /** Estimated price of one image in US dollars. Cloud models only. */
  priceUsd: Schema.optional(Schema.Number),
});
export type ImageCatalogModel = typeof ImageCatalogModel.Type;

/** The PC facts that decide fit. Same source as hardwareWatch/localModelCapacity.ts. */
export const ImageHardwareFit = Schema.Struct({
  unifiedMemory: Schema.optional(Schema.Boolean),
  gpuName: Schema.String,
  vramBytes: NonNegativeInt,
  ramBytes: NonNegativeInt,
  freeDiskBytes: NonNegativeInt,
});
export type ImageHardwareFit = typeof ImageHardwareFit.Type;

/** Settings the new Create view sends. All optional: the model default applies. */
export const ImageGenerateSettings = Schema.Struct({
  width: Schema.optional(PositiveInt),
  height: Schema.optional(PositiveInt),
  steps: Schema.optional(PositiveInt),
  guidance: Schema.optional(Schema.Number),
  negativePrompt: Schema.optional(Schema.String),
  sampler: Schema.optional(Schema.String),
});
export type ImageGenerateSettings = typeof ImageGenerateSettings.Type;

export class ImagesError extends Schema.TaggedError<ImagesError>()("ImagesError", {
  reason: Schema.Literals(["project_not_found", "invalid_input", "not_found", "storage"]),
  detail: Schema.optional(Schema.String),
}) {
  override get message(): string {
    return `Images failed (${this.reason})${this.detail ? `: ${this.detail}` : ""}.`;
  }
}
