// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "@effect/vitest";
import {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  ImagesError,
  type ImagesGenerateInput,
  type ImagesSetupInput,
  type ImagesState,
  type Project,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { McpSchema, McpServer } from "effect/ai";
import * as HardwareWatch from "#server/hardwareWatch/HardwareWatch.ts";
import * as ImageService from "#server/images/ImageService.ts";
import { saveImageWithRecipe } from "#server/images/recipe.ts";
import * as ProjectService from "#server/project/ProjectService.ts";
import * as McpHttpServer from "../../McpHttpServer.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import { liveThreadsLayer } from "../../McpToolAccess.testkit.ts";
import * as ImagesHandlers from "./handlers.ts";
import { ImagesToolkit } from "./tools.ts";

const threadId = ThreadId.make("thread:images");
const project: Project = {
  id: ProjectId.make("project:mcp-test"),
  title: "Images test",
  workspaceRoot: "/images-test",
  defaultModelSelection: null,
  scripts: [],
  createdAt: "2026-11-09T00:00:00Z",
  updatedAt: "2026-11-09T00:00:00Z",
  deletedAt: null,
};
let nextChat = 0;
function makeScope(): McpInvocationContext.McpInvocationScope {
  const id = ThreadId.make(`thread:images:${++nextChat}`);
  return {
    environmentId: EnvironmentId.make("environment"),
    requestNamespace: `provider:${id}`,
    thread: {
      threadId: id,
      providerSessionId: `provider:${id}`,
      providerInstanceId: ProviderInstanceId.make("codex"),
    },
    client: undefined,
    capabilities: new Set(["orchestration"]),
    issuedAt: 0,
  };
}
const client = McpSchema.McpServerClient.of({
  clientId: 1,
  protocolVersion: "2025-06-18",
  clientCapabilities: {},
  clientInfo: { name: "images-test", version: "1" },
  initializePayload: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "images-test", version: "1" },
  },
  getClient: Effect.die("unused"),
});

function setup(
  installed = ["flux2klein"],
  options: {
    approval?: { required: boolean; seen: boolean };
    items?: ImagesState["items"];
    workspaceRoot?: string;
    generateError?: ImagesError;
  } = {},
) {
  const settings = { ...(options.approval ?? { required: true, seen: false }) };
  const submitted: ImagesGenerateInput[] = [];
  const installs: ImagesSetupInput[] = [];
  const activeProject = options.workspaceRoot
    ? { ...project, workspaceRoot: options.workspaceRoot }
    : project;
  const state: ImagesState = {
    source: {
      sourceId: "comfyui",
      label: "Image engine",
      baseUrl: "http://127.0.0.1:8189",
      online: false,
      busy: false,
      message: null,
    },
    setup: {
      phase: "ready",
      folder: "/models",
      total: 0,
      received: 0,
      error: null,
      installedModelIds: installed,
    },
    models: [],
    items: options.items ?? [],
    now: 1,
    workspaceRoot: activeProject.workspaceRoot,
    imagesFolder: "images",
  };
  const server = McpHttpServer.toolkitRegistration(ImagesToolkit, ImagesHandlers.layer).pipe(
    Layer.provideMerge(McpServer.McpServer.layer),
    Layer.provideMerge(liveThreadsLayer),
    Layer.provideMerge(Layer.mock(HardwareWatch.HardwareWatch)({})),
    Layer.provideMerge(
      Layer.mock(ProjectService.ProjectService)({
        getById: () => Effect.succeed(Option.some(activeProject)),
      }),
    ),
    Layer.provideMerge(
      Layer.mock(ImageService.ImageService)({
        subscribe: () => Stream.make(state),
        generate: (_project, input) =>
          options.generateError
            ? Effect.fail(options.generateError)
            : Effect.sync(() => {
                submitted.push(input);
                return { jobId: "job-one", queued: input.count };
              }),
        setup: (input) =>
          Effect.sync(() => {
            installs.push(input);
            return {
              ...state.setup!,
              phase: "downloading",
              modelId: input.modelId,
              folder: input.folder,
            };
          }),
        agentApproval: (markSeen) =>
          Effect.sync(() => {
            if (markSeen) settings.seen = true;
            return { ...settings };
          }),
        setAgentApproval: (input) =>
          Effect.sync(() => {
            Object.assign(settings, { required: input.required, seen: true });
            return { ...settings };
          }),
        cancel: () => Effect.succeed({ cancelled: 1 }),
      }),
    ),
  );
  const testScope = makeScope();
  const call = (name: string, args: Record<string, unknown> = {}) =>
    McpServer.McpServer.pipe(
      Effect.flatMap((mcp) => mcp.callTool({ name, arguments: args })),
      Effect.map((result) => ({
        isError: result.isError === true,
        json: JSON.parse(
          result.content
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join(""),
        ) as Record<string, unknown>,
      })),
      Effect.provideService(McpInvocationContext.McpInvocationContext, testScope),
      Effect.provideService(McpSchema.McpServerClient, client),
    );
  return { server, submitted, installs, settings, call };
}

describe("Images MCP", () => {
  it.effect("does not submit before chat approval", () => {
    const { server, submitted, call } = setup();
    return Effect.gen(function* () {
      const result = yield* call("leo_images_generate", {
        prompt: "a fox",
        clientRequestId: "not-approved",
      });
      expect(result.isError).toBe(true);
      expect(submitted).toEqual([]);
      expect(JSON.stringify(result.json)).toContain("Ask the user");
    }).pipe(Effect.provide(server));
  });
  it.effect("offers to stop asking only on the first ask", () => {
    const { server, settings, call } = setup();
    return Effect.gen(function* () {
      const first = yield* call("leo_images_generate", { prompt: "a fox", clientRequestId: "a" });
      const second = yield* call("leo_images_generate", { prompt: "a fox", clientRequestId: "b" });
      expect(JSON.stringify(first.json)).toContain("stop being asked");
      expect(JSON.stringify(second.json)).not.toContain("stop being asked");
      expect(settings.seen).toBe(true);
    }).pipe(Effect.provide(server));
  });

  it.effect("turns approval off when the user says so", () => {
    const { server, submitted, settings, call } = setup();
    return Effect.gen(function* () {
      yield* call("leo_images_generate", {
        prompt: "a fox",
        clientRequestId: "c",
        userApproved: true,
        turnOffApproval: true,
      });
      expect(settings.required).toBe(false);
      const next = yield* call("leo_images_generate", { prompt: "a cat", clientRequestId: "d" });
      expect(next.isError).toBe(false);
      expect(submitted).toHaveLength(2);
    }).pipe(Effect.provide(server));
  });

  it.effect("queues one image with the current project and installed model", () => {
    const { server, submitted, call } = setup();
    return Effect.gen(function* () {
      const result = yield* call("leo_images_generate", {
        prompt: "a fox app icon",
        width: 768,
        height: 1024,
        clientRequestId: "same-call",
        userApproved: true,
      });
      expect(result.isError).toBe(false);
      expect(result.json).toEqual({ jobId: "job-one", queued: 1 });
      expect(submitted).toMatchObject([
        {
          projectId: project.id,
          modelIds: ["flux2klein"],
          count: 1,
          width: 768,
          height: 1024,
          clientRequestId: expect.stringMatching(/^[a-f0-9]{64}$/),
        },
      ]);
    }).pipe(Effect.provide(server));
  });

  it.effect("reports setup required without submitting an image", () => {
    const { server, submitted, call } = setup([]);
    return Effect.gen(function* () {
      const result = yield* call("leo_images_generate", {
        prompt: "a fox",
        clientRequestId: "missing-model",
        userApproved: true,
      });
      expect(result.isError).toBe(true);
      expect(submitted).toEqual([]);
    }).pipe(Effect.provide(server));
  });

  it.effect("reads the current project's model readiness", () => {
    const { server, call } = setup();
    return Effect.gen(function* () {
      const result = yield* call("leo_images_status");
      expect(result.isError).toBe(false);
      expect(result.json).toMatchObject({
        workspaceRoot: project.workspaceRoot,
        setup: { installedModelIds: ["flux2klein"] },
      });
    }).pipe(Effect.provide(server));
  });

  it.effect("searches past images and recipes in leo_images_library", () =>
    Effect.gen(function* () {
      const root = yield* Effect.acquireRelease(
        Effect.promise(() => NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "images-lib-"))),
        (dir) => Effect.promise(() => NodeFSP.rm(dir, { recursive: true, force: true })),
      );
      const saved = yield* Effect.promise(() =>
        saveImageWithRecipe({
          dir: NodePath.join(root, "images"),
          bytes: new Uint8Array([1, 2, 3]),
          base: "20261216-120000_flux2klein_42",
          recipe: {
            source: "comfyui",
            prompt: "a neon fox badge",
            seed: 42,
            modelId: "flux2klein",
            modelLabel: "FLUX.2 klein 4B",
            settings: { width: 1024, height: 1024, steps: 4 },
            createdAt: "2026-12-16T12:00:00Z",
            seconds: 12,
          },
        }),
      );
      const { server, call } = setup(["flux2klein"], {
        workspaceRoot: root,
        items: [
          {
            id: `disk-${saved.name}`,
            jobId: "disk",
            prompt: "a neon fox badge",
            modelId: "flux2klein",
            modelLabel: "FLUX.2 klein 4B",
            seed: 42,
            status: "done",
            createdAt: 2,
            startedAt: null,
            seconds: 12,
            file: `images/${saved.name}.png`,
            kept: true,
            error: null,
            width: 1024,
            height: 1024,
          },
        ],
      });
      const result = yield* call("leo_images_library", {
        query: "fox",
        keptOnly: true,
      }).pipe(Effect.provide(server));
      expect(result.isError).toBe(false);
      expect(result.json).toMatchObject({
        total: 1,
        nextOffset: null,
        items: [
          {
            prompt: "a neon fox badge",
            modelId: "flux2klein",
            seed: 42,
            kept: true,
            source: "comfyui",
            settings: { width: 1024, height: 1024, steps: 4 },
          },
        ],
      });
    }),
  );

  it.effect("requires approval before installing a model and reuses configured folder", () => {
    const { server, installs, settings, call } = setup(["flux2klein"]);
    return Effect.gen(function* () {
      const denied = yield* call("leo_images_install", { modelId: "zimage" });
      expect(denied.isError).toBe(true);
      expect(installs).toEqual([]);

      const ok = yield* call("leo_images_install", { modelId: "zimage", userApproved: true });
      expect(ok.isError).toBe(false);
      expect(installs).toEqual([{ folder: "/models", modelId: "zimage" }]);

      // The chat said yes once, but each download still needs its own yes.
      const again = yield* call("leo_images_install", { modelId: "qwen" });
      expect(again.isError).toBe(true);
      expect(installs).toHaveLength(1);

      const already = yield* call("leo_images_install", {
        modelId: "flux2klein",
        userApproved: true,
      });
      expect(already.isError).toBe(false);
      expect(already.json).toMatchObject({ alreadyInstalled: true });
      expect(installs).toHaveLength(1);
    }).pipe(Effect.provide(server));
  });

  it.effect("leo_images_edit forwards the reference image", () => {
    const { server, submitted, call } = setup(["flux2klein"]);
    return Effect.gen(function* () {
      const ok = yield* call("leo_images_edit", {
        prompt: "make it blue",
        referenceItemId: "item-1",
        clientRequestId: "edit-1",
        userApproved: true,
      });
      expect(ok.isError).toBe(false);
      expect(submitted[0]).toMatchObject({ prompt: "make it blue", referenceItemId: "item-1" });
    }).pipe(Effect.provide(server));
  });

  it.effect("leo_images_upscale runs the upscale model on the reference image", () => {
    const { server, submitted, call } = setup(["flux2klein"]);
    return Effect.gen(function* () {
      const ok = yield* call("leo_images_upscale", {
        referenceItemId: "item-1",
        clientRequestId: "up-1",
        userApproved: true,
      });
      expect(ok.isError).toBe(false);
      expect(submitted[0]).toMatchObject({ modelIds: ["upscale"], referenceItemId: "item-1" });
    }).pipe(Effect.provide(server));
  });

  it.effect("leo_images_expand forwards the padding to klein", () => {
    const { server, submitted, call } = setup(["flux2klein"]);
    return Effect.gen(function* () {
      const expand = { left: 64, top: 0, right: 64, bottom: 0 };
      const ok = yield* call("leo_images_expand", {
        referenceItemId: "item-1",
        expand,
        prompt: "more sky",
        clientRequestId: "ex-1",
        userApproved: true,
      });
      expect(ok.isError).toBe(false);
      expect(submitted[0]).toMatchObject({ modelIds: ["flux2klein"], expand });
    }).pipe(Effect.provide(server));
  });

  it.effect("requires approval for leo_images_compare and forwards caps failures", () => {
    const { server, submitted, call } = setup(["flux2klein", "zimage"]);
    return Effect.gen(function* () {
      const denied = yield* call("leo_images_compare", {
        prompt: "a glass teapot",
        clientRequestId: "cmp-1",
      });
      expect(denied.isError).toBe(true);
      expect(submitted).toEqual([]);

      const ok = yield* call("leo_images_compare", {
        prompt: "a glass teapot",
        seed: 77,
        clientRequestId: "cmp-1",
        userApproved: true,
      });
      expect(ok.isError).toBe(false);
      expect(ok.json).toMatchObject({
        jobId: "job-one",
        queued: 1,
        modelIds: ["flux2klein", "zimage"],
      });
      expect(submitted[0]).toMatchObject({
        prompt: "a glass teapot",
        seed: 77,
        modelIds: ["flux2klein", "zimage"],
      });
    }).pipe(Effect.provide(server));
  });

  it.effect("surfaces spend cap errors from ImageService in leo_images_compare", () => {
    const { server, call } = setup(["flux2klein", "zimage"], {
      generateError: new ImagesError({
        reason: "invalid_input",
        detail: "Monthly image spend cap ($5.00) reached.",
      }),
    });
    return Effect.gen(function* () {
      const result = yield* call("leo_images_compare", {
        prompt: "a glass teapot",
        modelIds: ["openrouter/black-forest-labs/flux.2-pro", "flux2klein"],
        clientRequestId: "cmp-cap",
        userApproved: true,
      });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.json)).toContain("spend cap");
    }).pipe(Effect.provide(server));
  });

  it.effect("paginates and filters leo_images_library by modelId", () => {
    const baseItem = {
      jobId: "j1",
      modelLabel: "FLUX.2 klein 4B",
      seed: 1,
      status: "done" as const,
      createdAt: 1,
      startedAt: null,
      seconds: 5,
      kept: false,
      error: null,
      width: 512,
      height: 512,
    };
    const { server, call } = setup(["flux2klein", "zimage"], {
      items: [
        { ...baseItem, id: "1", prompt: "first sun", modelId: "flux2klein", file: "images/1.png" },
        {
          ...baseItem,
          id: "2",
          prompt: "second moon",
          modelId: "zimage",
          modelLabel: "Z-Image",
          file: "images/2.png",
        },
        { ...baseItem, id: "3", prompt: "third star", modelId: "flux2klein", file: "images/3.png" },
      ],
    });
    return Effect.gen(function* () {
      const page1 = yield* call("leo_images_library", {
        modelId: "flux2klein",
        limit: 1,
        offset: 0,
      });
      expect(page1.isError).toBe(false);
      expect(page1.json).toMatchObject({ total: 2, nextOffset: 1 });
      const page2 = yield* call("leo_images_library", {
        modelId: "flux2klein",
        limit: 1,
        offset: 1,
      });
      expect(page2.isError).toBe(false);
      expect(page2.json).toMatchObject({ total: 2, nextOffset: null });
    }).pipe(Effect.provide(server));
  });
});
