// @effect-diagnostics nodeBuiltinImport:off preferSchemaOverJson:off - The base address is a tiny settings file in the state folder.
/**
 * Images service: the Effect wrapper around the plain `ImagesEngine`.
 * It turns the engine into RPC methods and a live state stream for the Images panel.
 */
import {
  ImagesError,
  type ImagesCancelInput,
  type ImagesCloudState,
  type ImagesGenerateInput,
  type ImagesGenerateResult,
  type ImagesKeepInput,
  type ImagesImportReferenceInput,
  type ImagesDeleteInput,
  type ImagesRetentionInput,
  type ImagesAgentApproval,
  type ImagesAgentApprovalInput,
  type ImagesRetryInput,
  type ImagesSetBaseUrlInput,
  type ImagesSetCloudInput,
  type ImagesState,
  type ImagesSetupInput,
  type ImagesSetupState,
  type Project,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";

import * as ServerConfig from "../config.ts";
import { keepDamagedCopy } from "../damagedFile.ts";
import * as HardwareWatch from "../hardwareWatch/HardwareWatch.ts";
import { DEFAULT_COMFY_URL, createComfyAdapter, normalizeBaseUrl } from "./comfyAdapter.ts";
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import { combineSources } from "./combinedSource.ts";
import { ImagesEngine } from "./ImagesEngine.ts";
import { OPENROUTER_PREFIX, createOpenRouterSource } from "./openRouterSource.ts";
import { createSpendLedger } from "./spendLedger.ts";
import { withOnDemandStart, type LaunchConfig } from "./onDemandSource.ts";
import { engineDownloadBytes, installImageEngine } from "./engineInstall.ts";
import { modelDownloadBytes } from "@t3tools/shared/imageAssets";
import { installImageModel, writeImageModelPaths } from "./modelInstall.ts";
import {
  parseThreadSegmentFromAttachmentId,
  PENDING_ATTACHMENT_THREAD_SEGMENT,
  resolveAttachmentPathById,
} from "../attachmentStore.ts";

/** How often the panel re-checks that ComfyUI answers while it is open. */
const STATUS_POLL_MS = 5_000;

export class ImageService extends Context.Service<
  ImageService,
  {
    /** Live state of one project: connection, models, queue and finished images. */
    readonly subscribe: (project: Project) => Stream.Stream<ImagesState, ImagesError>;
    readonly generate: (
      project: Project,
      input: ImagesGenerateInput,
    ) => Effect.Effect<ImagesGenerateResult, ImagesError>;
    readonly importReference: (
      project: Project,
      input: ImagesImportReferenceInput,
    ) => Effect.Effect<{ readonly itemId: string }, ImagesError>;
    readonly remove: (
      project: Project,
      input: ImagesDeleteInput,
    ) => Effect.Effect<{ readonly removed: boolean }, ImagesError>;
    /** Reads the agent image approval setting. Pass `markSeen` when an agent asks the first time. */
    readonly agentApproval: (markSeen?: boolean) => Effect.Effect<ImagesAgentApproval, ImagesError>;
    readonly setAgentApproval: (
      input: ImagesAgentApprovalInput,
    ) => Effect.Effect<ImagesAgentApproval, ImagesError>;
    readonly setRetention: (
      input: ImagesRetentionInput,
    ) => Effect.Effect<{ readonly enabled: boolean }, ImagesError>;
    /** Saves or removes the OpenRouter key and sets the spend caps. */
    readonly setCloud: (input: ImagesSetCloudInput) => Effect.Effect<ImagesCloudState, ImagesError>;
    readonly cancel: (
      input: ImagesCancelInput,
    ) => Effect.Effect<{ readonly cancelled: number }, ImagesError>;
    readonly keep: (
      project: Project,
      input: ImagesKeepInput,
    ) => Effect.Effect<{ readonly kept: boolean }, ImagesError>;
    readonly retry: (
      project: Project,
      input: ImagesRetryInput,
    ) => Effect.Effect<{ readonly queued: number }, ImagesError>;
    readonly setBaseUrl: (
      input: ImagesSetBaseUrlInput,
    ) => Effect.Effect<{ readonly baseUrl: string }, ImagesError>;
    readonly setup: (
      input: ImagesSetupInput,
    ) => Effect.Effect<ImagesSetupState, ImagesError, HardwareWatch.HardwareWatch>;
  }
>()("t3/images/ImageService") {}

const readSavedBaseUrl = (file: string): string | null => {
  try {
    const value = JSON.parse(NodeFS.readFileSync(file, "utf8")) as { baseUrl?: unknown };
    return typeof value.baseUrl === "string" ? normalizeBaseUrl(value.baseUrl) : null;
  } catch {
    return null;
  }
};

const readSettings = (file: string): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(NodeFS.readFileSync(file, "utf8"));
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    keepDamagedCopy(file);
    return {};
  }
};

/**
 * The start setting lives in the same file as the base address: `startCommand`, `startFolder`
 * and `idleMinutes`. Without `startCommand` the person starts ComfyUI by hand, as before.
 */
const readLaunchConfig = (file: string): LaunchConfig | null => {
  const settings = readSettings(file);
  const command =
    typeof settings["startCommand"] === "string" ? settings["startCommand"].trim() : "";
  if (command.length === 0) return null;
  const folder = typeof settings["startFolder"] === "string" ? settings["startFolder"].trim() : "";
  const idle = settings["idleMinutes"];
  return {
    command,
    ...(Array.isArray(settings["startArgs"]) &&
    settings["startArgs"].every((arg) => typeof arg === "string")
      ? { args: settings["startArgs"] as string[] }
      : {}),
    folder: folder.length > 0 ? folder : null,
    idleMinutes: typeof idle === "number" && idle >= 1 ? Math.round(idle) : 10,
  };
};

/** Start the command in the background. The returned kill stops the whole process tree. */
const launchComfy = (config: LaunchConfig, platform: NodeJS.Platform) => {
  const child = NodeChildProcess.spawn(config.command, [...(config.args ?? [])], {
    cwd: config.folder ?? undefined,
    shell: config.args === undefined,
    stdio: "ignore",
    windowsHide: true,
  });
  let exited = false;
  child.once("error", () => {
    exited = true;
  });
  child.once("exit", () => {
    exited = true;
  });
  const pid = child.pid;
  return {
    hasExited: () => exited,
    kill: () => {
      if (pid === undefined || exited) return;
      if (platform === "win32") {
        NodeChildProcess.execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => undefined);
      } else {
        child.kill();
      }
    },
  };
};

const make = Effect.gen(function* () {
  const platform = yield* HostProcess.Platform;
  const arch = yield* HostProcess.Architecture;
  const scope = yield* Effect.scope;
  const clock = yield* Clock.Clock;
  const config = yield* ServerConfig.ServerConfig;
  const net = yield* NetService.NetService;
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  const OPENROUTER_SECRET = "images-openrouter-key";
  let openrouterKey: string | null = yield* secrets.get(OPENROUTER_SECRET).pipe(
    Effect.map((saved) =>
      Option.isSome(saved) ? new TextDecoder().decode(saved.value).trim() || null : null,
    ),
    Effect.catch(() => Effect.succeed(null)),
  );
  const ledger = createSpendLedger({
    file: NodePath.join(config.stateDir, "images", "spend.json"),
  });
  const settingsFile = NodePath.join(config.stateDir, "images", "settings.json");
  const retentionFile = NodePath.join(config.stateDir, "images", "retention.json");
  let retentionEnabled = readSettings(retentionFile)["enabled"] === true;
  const approvalFile = NodePath.join(config.stateDir, "images", "approval.json");
  const savedApproval = readSettings(approvalFile);
  let agentApproval: ImagesAgentApproval = {
    required: savedApproval["required"] !== false,
    seen: savedApproval["seen"] === true,
  };
  const saveApproval = (next: ImagesAgentApproval) =>
    Effect.try({
      try: () => {
        NodeFS.mkdirSync(NodePath.dirname(approvalFile), { recursive: true });
        NodeFS.writeFileSync(`${approvalFile}.tmp`, JSON.stringify(next));
        NodeFS.renameSync(`${approvalFile}.tmp`, approvalFile);
        agentApproval = next;
        PubSub.publishUnsafe(changes, undefined);
        return next;
      },
      catch: storage,
    });
  let baseUrl = readSavedBaseUrl(settingsFile) ?? DEFAULT_COMFY_URL;

  const changes = yield* PubSub.sliding<void>(1);
  let setupController: AbortController | null = null;
  let setupState: ImagesSetupState = {
    platform,
    architecture: arch,
    phase: readLaunchConfig(settingsFile)?.args ? "ready" : "not-installed",
    received: 0,
    total: platform === "win32" || platform === "darwin" ? engineDownloadBytes(platform) : 0,
    engineBytes: platform === "win32" || platform === "darwin" ? engineDownloadBytes(platform) : 0,
    folder:
      typeof readSettings(settingsFile)["installFolder"] === "string"
        ? (readSettings(settingsFile)["installFolder"] as string)
        : config.stateDir,
    error: null,
    installedModelIds: Array.isArray(readSettings(settingsFile)["installedModelIds"])
      ? (readSettings(settingsFile)["installedModelIds"] as string[]).filter(
          (id) => typeof id === "string",
        )
      : [],
  };
  yield* Effect.addFinalizer(() => Effect.sync(() => setupController?.abort()));
  const source = withOnDemandStart(createComfyAdapter({ baseUrl: () => baseUrl }), {
    readConfig: () => readLaunchConfig(settingsFile),
    launch: async (launchConfig) => {
      if (launchConfig.args === undefined) return launchComfy(launchConfig, platform);
      const port = await Effect.runPromise(net.findAvailablePort(8189));
      baseUrl = `http://127.0.0.1:${port}`;
      return launchComfy(
        { ...launchConfig, args: [...launchConfig.args, "--port", String(port)] },
        platform,
      );
    },
    // Effect timers keep the timer and the wait on the same fiber system as the rest of the server.
    setTimer: (run, ms) => Effect.runFork(Effect.andThen(Effect.sleep(ms), Effect.sync(run))),
    clearTimer: (timer) => {
      Effect.runFork(Fiber.interrupt(timer as Fiber.Fiber<void>));
    },
    sleep: (ms) => Effect.runPromise(Effect.sleep(ms)),
  });
  yield* Effect.addFinalizer(() => Effect.sync(() => source.dispose()));
  // The cloud list loads only once someone opens Images, so a start of the server makes no network call.
  let cloudListed = false;
  const cloud = createOpenRouterSource({
    apiKey: () => openrouterKey,
    ledger,
    enabled: () => cloudListed,
    // The list loads in the background, so a new list reaches the panel through the engine.
    onModelsChange: () => void engine.loadModels(),
  });
  const combined = combineSources(source, cloud);
  const engine = new ImagesEngine({
    source: combined,
    onChange: () => {
      PubSub.publishUnsafe(changes, undefined);
    },
  });
  yield* Effect.promise(() => engine.loadModels());

  const storage = (cause: unknown) =>
    new ImagesError({
      reason: "storage",
      detail: cause instanceof Error ? cause.message : String(cause),
    });

  const cleanupQueue = yield* Queue.sliding<string>(128);
  const cleanupLast = new Map<string, number>();
  yield* Stream.fromQueue(cleanupQueue).pipe(
    Stream.runForEach((root) =>
      Effect.tryPromise({
        try: (signal) => engine.cleanup(root, () => retentionEnabled && !signal.aborted),
        catch: storage,
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning("Image cleanup failed", { detail: error.detail }),
        ),
      ),
    ),
    Effect.forkIn(scope),
  );
  const scheduleCleanup = Effect.fn("ImageService.scheduleCleanup")(function* (root: string) {
    const now = clock.currentTimeMillisUnsafe();
    if (!retentionEnabled || now - (cleanupLast.get(root) ?? 0) < 86400000) return;
    cleanupLast.delete(root);
    cleanupLast.set(root, now);
    if (cleanupLast.size > 128) cleanupLast.delete(cleanupLast.keys().next().value!);
    yield* Queue.offer(cleanupQueue, root);
  });

  const subscribe = (project: Project): Stream.Stream<ImagesState, ImagesError> =>
    Stream.unwrap(
      Effect.gen(function* () {
        yield* Effect.tryPromise({
          try: () => engine.hydrate(project.workspaceRoot),
          catch: storage,
        });
        yield* scheduleCleanup(project.workspaceRoot);
        yield* Effect.sync(() => {
          if (cloudListed) return;
          cloudListed = true;
          void engine.loadModels();
        });
        const snapshot = Effect.sync(() => ({
          ...engine.snapshot(project.workspaceRoot),
          setup: setupState,
          retentionEnabled,
          agentApproval,
          cloud: ledger.state(openrouterKey !== null),
        }));
        // The first snapshot goes out at once. The tick checks the connection and publishes a change.
        const polling = Stream.tick(STATUS_POLL_MS).pipe(
          Stream.mapEffect(() => Effect.promise(() => engine.refreshStatus())),
          Stream.drain,
        );
        const updates = Stream.concat(
          Stream.fromEffect(snapshot),
          Stream.fromPubSub(changes).pipe(Stream.mapEffect(() => snapshot)),
        );
        return Stream.merge(updates, polling);
      }),
    );

  const generate = (project: Project, input: ImagesGenerateInput) =>
    Effect.gen(function* () {
      if (input.modelIds.some((id) => id.startsWith(OPENROUTER_PREFIX))) {
        yield* Effect.promise(() => cloud.ready());
      }
      const known = new Set((yield* Effect.promise(() => combined.listModels())).map((m) => m.id));
      const unknown = input.modelIds.find((id) => !known.has(id));
      if (unknown !== undefined) {
        return yield* new ImagesError({
          reason: "invalid_input",
          detail: `Unknown model: ${unknown}`,
        });
      }
      if (setupController)
        return yield* new ImagesError({
          reason: "invalid_input",
          detail: "Wait for image setup to finish.",
        });
      const paidModels = input.modelIds.filter((id) => id.startsWith(OPENROUTER_PREFIX));
      if (paidModels.length > 0) {
        if (openrouterKey === null)
          return yield* new ImagesError({
            reason: "invalid_input",
            detail: "Add your OpenRouter key in Images settings first.",
          });
        // The whole press is checked now. Each image is checked again when it runs.
        const estimate = paidModels.reduce((sum, id) => sum + cloud.priceOf(id), 0) * input.count;
        const blocked = ledger.check(estimate);
        if (blocked !== null)
          return yield* new ImagesError({ reason: "invalid_input", detail: blocked });
      }
      return yield* Effect.try({
        try: () =>
          engine.enqueue({
            workspaceRoot: project.workspaceRoot,
            prompt: input.prompt,
            modelIds: input.modelIds,
            seed: input.seed,
            count: input.count,
            ...(input.width === undefined ? {} : { width: input.width }),
            ...(input.height === undefined ? {} : { height: input.height }),
            ...(input.referenceItemId === undefined
              ? {}
              : { referenceItemId: input.referenceItemId }),
            ...(input.maskPng === undefined ? {} : { maskPng: input.maskPng }),
            ...(input.expand === undefined ? {} : { expand: input.expand }),
            ...(input.clientRequestId === undefined
              ? {}
              : { clientRequestId: input.clientRequestId }),
          }),
        catch: (cause) =>
          new ImagesError({
            reason: "invalid_input",
            detail: cause instanceof Error ? cause.message : "Invalid image request.",
          }),
      });
    });

  const keep = (project: Project, input: ImagesKeepInput) =>
    Effect.gen(function* () {
      const kept = yield* Effect.tryPromise({
        try: () =>
          engine.keep({
            workspaceRoot: project.workspaceRoot,
            itemId: input.itemId,
            kept: input.kept,
          }),
        catch: storage,
      });
      if (kept === null) {
        return yield* new ImagesError({ reason: "not_found", detail: input.itemId });
      }
      return { kept };
    });

  const retry = (project: Project, input: ImagesRetryInput) =>
    Effect.gen(function* () {
      const queued = engine.retry({ workspaceRoot: project.workspaceRoot, itemId: input.itemId });
      if (queued === null) {
        return yield* new ImagesError({ reason: "not_found", detail: input.itemId });
      }
      return { queued };
    });

  const setBaseUrl = (input: ImagesSetBaseUrlInput) =>
    Effect.gen(function* () {
      const next = normalizeBaseUrl(input.baseUrl);
      if (next === null) {
        return yield* new ImagesError({
          reason: "invalid_input",
          detail: "Use a web address such as http://127.0.0.1:8188.",
        });
      }
      yield* Effect.try({
        try: () => {
          NodeFS.mkdirSync(NodePath.dirname(settingsFile), { recursive: true });
          NodeFS.writeFileSync(
            settingsFile,
            `${JSON.stringify({ ...readSettings(settingsFile), baseUrl: next }, null, 2)}\n`,
          );
        },
        catch: storage,
      });
      baseUrl = next;
      yield* Effect.promise(() => engine.refreshStatus());
      return { baseUrl: next };
    });

  const setup = Effect.fn("ImageService.setup")(function* (input: ImagesSetupInput) {
    if (setupController) return setupState;
    if (!NodePath.isAbsolute(input.folder)) {
      return yield* new ImagesError({
        reason: "invalid_input",
        detail: "Choose an absolute installation folder.",
      });
    }
    const hardwareWatch = yield* HardwareWatch.HardwareWatch;
    const sample = yield* hardwareWatch.latestSample;
    const supportedGpu =
      platform === "darwin" && arch === "arm64"
        ? true
        : platform === "win32" &&
          arch === "x64" &&
          sample?.gpus.some(
            (gpu) => /nvidia/i.test(gpu.name) && (gpu.vramTotalBytes ?? 0) >= 6 * 1024 ** 3,
          );
    if (!supportedGpu || !sample || sample.memory.totalBytes < 8 * 1024 ** 3) {
      return yield* new ImagesError({
        reason: "invalid_input",
        detail:
          "Setup needs NVIDIA graphics with 6 GB or Apple Silicon, plus 8 GB of memory. Wait for the hardware check.",
      });
    }
    if (setupController) return setupState;
    if (engine.isBusy())
      return yield* new ImagesError({
        reason: "invalid_input",
        detail: "Finish or cancel the image queue before setup.",
      });
    const controller = new AbortController();
    const modelId = input.modelId ?? "flux2klein";
    const engineBytes = engineDownloadBytes(platform === "darwin" ? "darwin" : "win32");
    const totalBytes = engineBytes + modelDownloadBytes(modelId);
    setupController = controller;
    setupState = {
      ...setupState,
      phase: "downloading",
      folder: input.folder,
      received: 0,
      error: null,
      total: totalBytes,
      modelId,
    };
    PubSub.publishUnsafe(changes, undefined);
    const install = Effect.tryPromise({
      try: async () => {
        let lastUpdate = 0;
        const root = NodePath.join(input.folder, "LeonidasImages");
        const savedSettings = readSettings(settingsFile);
        const previousFolders = Array.isArray(savedSettings["modelFolders"])
          ? (savedSettings["modelFolders"] as unknown[]).filter(
              (folder): folder is string => typeof folder === "string",
            )
          : [];
        if (typeof savedSettings["installFolder"] === "string") {
          previousFolders.push(
            NodePath.join(savedSettings["installFolder"], "LeonidasImages", "data", "models"),
          );
        }
        const reused = await installImageModel({
          modelId,
          folder: NodePath.join(root, "data", "models"),
          existingFolders: [...(input.existingFolders ?? []), ...previousFolders],
          reserveBytes: 12 * 1024 ** 3,
          signal: controller.signal,
          onProgress: (received) => {
            setupState = {
              ...setupState,
              phase: "downloading",
              received,
            };
            if (
              clock.currentTimeMillisUnsafe() - lastUpdate >= 1000 ||
              setupState.received === totalBytes
            ) {
              lastUpdate = clock.currentTimeMillisUnsafe();
              PubSub.publishUnsafe(changes, undefined);
            }
          },
        });
        const launch = await installImageEngine({
          folder: input.folder,
          platform,
          arch,
          signal: controller.signal,
          onProgress: (received, total) => {
            setupState = {
              ...setupState,
              received: modelDownloadBytes(modelId) + received,
              total: totalBytes,
              phase: received === total ? "extracting" : "downloading",
            };
            if (clock.currentTimeMillisUnsafe() - lastUpdate >= 250 || received === total) {
              lastUpdate = clock.currentTimeMillisUnsafe();
              PubSub.publishUnsafe(changes, undefined);
            }
          },
        });
        const extraPaths = NodePath.join(root, "model-paths.yaml");
        const modelFolders = [...new Set([...previousFolders, ...reused])];
        await writeImageModelPaths(extraPaths, modelFolders);
        const installedModelIds = [...new Set([...(setupState.installedModelIds ?? []), modelId])];
        await NodeFSP.mkdir(NodePath.dirname(settingsFile), { recursive: true });
        await NodeFSP.writeFile(
          settingsFile,
          JSON.stringify({
            ...readSettings(settingsFile),
            startCommand: launch.command,
            startArgs: [...launch.args, "--extra-model-paths-config", extraPaths],
            startFolder: launch.folder,
            idleMinutes: 1,
            installedModelIds,
            installFolder: input.folder,
            modelFolders,
          }),
        );
        source.reset();
        setupState = { ...setupState, phase: "ready", error: null, installedModelIds };
      },
      catch: storage,
    }).pipe(
      Effect.catch((error) =>
        Effect.sync(() => {
          setupState = {
            ...setupState,
            phase: controller.signal.aborted ? "cancelled" : "error",
            error: error.detail ?? "Image setup failed. Try again.",
          };
        }),
      ),
      Effect.ensuring(
        Effect.sync(() => {
          setupController = null;
          PubSub.publishUnsafe(changes, undefined);
        }),
      ),
    );
    yield* Effect.forkIn(install, scope);
    return setupState;
  });

  return ImageService.of({
    remove: (project, input) =>
      Effect.tryPromise({
        try: async () => ({
          removed: await engine.remove({
            workspaceRoot: project.workspaceRoot,
            itemId: input.itemId,
          }),
        }),
        catch: storage,
      }),
    agentApproval: Effect.fn("ImageService.agentApproval")(function* (markSeen) {
      return markSeen && !agentApproval.seen
        ? yield* saveApproval({ ...agentApproval, seen: true })
        : agentApproval;
    }),
    setAgentApproval: Effect.fn("ImageService.setAgentApproval")(function* (input) {
      return yield* saveApproval({ required: input.required, seen: true });
    }),
    setRetention: Effect.fn("ImageService.setRetention")(function* (input) {
      yield* Effect.try({
        try: () => {
          NodeFS.mkdirSync(NodePath.dirname(retentionFile), { recursive: true });
          NodeFS.writeFileSync(`${retentionFile}.tmp`, JSON.stringify({ enabled: input.enabled }));
          NodeFS.renameSync(`${retentionFile}.tmp`, retentionFile);
          retentionEnabled = input.enabled;
          cleanupLast.clear();
          PubSub.publishUnsafe(changes, undefined);
        },
        catch: storage,
      });
      for (const root of engine.workspaceRoots()) yield* scheduleCleanup(root);
      return { enabled: retentionEnabled };
    }),
    setCloud: Effect.fn("ImageService.setCloud")(function* (input) {
      if (input.openrouterKey !== undefined) {
        const key = input.openrouterKey;
        yield* (
          key === null
            ? secrets.remove(OPENROUTER_SECRET)
            : secrets.set(OPENROUTER_SECRET, new TextEncoder().encode(key))
        ).pipe(Effect.mapError(storage));
        openrouterKey = key;
      }
      if (input.caps) {
        const { dayUsd, weekUsd, monthUsd } = input.caps;
        ledger.setCaps({
          ...(dayUsd === undefined ? {} : { dayUsd }),
          ...(weekUsd === undefined ? {} : { weekUsd }),
          ...(monthUsd === undefined ? {} : { monthUsd }),
        });
      }
      PubSub.publishUnsafe(changes, undefined);
      return ledger.state(openrouterKey !== null);
    }),
    importReference: Effect.fn("ImageService.importReference")(function* (project, input) {
      const file =
        parseThreadSegmentFromAttachmentId(input.attachmentId) === PENDING_ATTACHMENT_THREAD_SEGMENT
          ? resolveAttachmentPathById({
              attachmentsDir: config.attachmentsDir,
              attachmentId: input.attachmentId,
            })
          : null;
      if (!file)
        return yield* new ImagesError({
          reason: "invalid_input",
          detail: "Upload a PNG image before importing it.",
        });
      return yield* Effect.tryPromise({
        try: () => engine.importReference({ workspaceRoot: project.workspaceRoot, file }),
        catch: storage,
      });
    }),
    subscribe,
    generate,
    cancel: (input) =>
      Effect.promise(() => {
        if (input.stopRunning && input.jobId === undefined) setupController?.abort();
        return engine.cancel(input);
      }).pipe(Effect.map((cancelled) => ({ cancelled }))),
    keep,
    retry,
    setBaseUrl,
    setup,
  });
});

export const layer = Layer.effect(ImageService, make);
