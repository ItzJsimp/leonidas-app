import { describe, expect, it } from "@effect/vitest";
import { vi } from "vite-plus/test";
import { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import { McpSchema, McpServer } from "effect/ai";

import * as LocalModelsService from "#server/localModels/LocalModelsService.ts";
import * as RestartPauseService from "#server/orchestration-v2/RestartPauseService.ts";
import * as ScribeEngine from "#server/scribe/ScribeEngine.ts";
import * as ThreadManagementService from "#server/orchestration-v2/ThreadManagementService.ts";
import * as McpHttpServer from "../../McpHttpServer.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import { layer } from "./handlers.ts";
import { ActionToolkit } from "./tools.ts";

// The run tool may only answer. Any pull, stop or remove call is recorded and must stay at zero.
const calls = vi.hoisted(() => ({ answer: [] as string[], other: [] as string[] }));
const notInstalled = { reason: "not_found", detail: "This model is not installed." };

const models = {
  answer: (input: { model: string }) => {
    calls.answer.push(input.model);
    return input.model === "installed:1b"
      ? Effect.succeed({ text: "ok", tokensPerSecond: 10, seconds: 1 })
      : Effect.fail(notInstalled);
  },
  pull: () => Effect.sync(() => calls.other.push("pull")),
  remove: () => Effect.sync(() => calls.other.push("remove")),
  stop: () => Effect.sync(() => calls.other.push("stop")),
  cancelPull: () => Effect.sync(() => calls.other.push("cancelPull")),
};

const server = McpHttpServer.toolkitRegistration(ActionToolkit, layer).pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(LocalModelsService.LocalModelsService, models as never),
      Layer.mock(RestartPauseService.RestartPauseService)({}),
      Layer.succeed(ScribeEngine.ScribeEngine, {
        getDictionary: Effect.sync(() => savedDictionary),
        putDictionary: (dictionary: unknown) =>
          Effect.gen(function* () {
            // A real save takes time, so a second add can start before it ends.
            yield* Effect.yieldNow;
            dictionaryWrites.push(dictionary);
            savedDictionary = dictionary;
            return dictionary;
          }),
      } as never),
      Layer.succeed(ThreadManagementService.ThreadManagementService, {} as never),
    ),
  ),
  Layer.provideMerge(McpServer.McpServer.layer),
);

const mcpClient = McpSchema.McpServerClient.of({
  clientId: 1,
  protocolVersion: "2025-06-18",
  clientCapabilities: {},
  clientInfo: { name: "mcp-test", version: "1" },
  initializePayload: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "mcp-test", version: "1" },
  },
  getClient: Effect.die("unused"),
});

const fullAccessClient: McpInvocationContext.McpInvocationScope = {
  environmentId: EnvironmentId.make("environment"),
  capabilities: new Set(["orchestration"] as const),
  issuedAt: 0,
  requestNamespace: "client:session",
  thread: undefined,
  client: { sessionId: "session", label: "Claude Code", access: "full-access" },
};

const dictionaryWrites: unknown[] = [];
let savedDictionary: unknown = { replacements: [] };
const callDictionaryAdd = (heard: string, meant: string) =>
  McpServer.McpServer.pipe(
    Effect.flatMap((mcp) =>
      mcp.callTool({ name: "leo_scribe_dictionary_add", arguments: { heard, meant } }),
    ),
    Effect.map(({ isError }) => ({ isError })),
    Effect.provideService(McpInvocationContext.McpInvocationContext, fullAccessClient),
    Effect.provideService(McpSchema.McpServerClient, mcpClient),
  );

const callRun = (model: string) =>
  McpServer.McpServer.pipe(
    Effect.flatMap((mcp) =>
      mcp.callTool({
        name: "leo_local_models_run",
        arguments: { model, prompt: "Say ok." },
      }),
    ),
    Effect.map(({ content, isError }) => ({
      isError,
      text: content.map((part) => (part.type === "text" ? part.text : "")).join(""),
    })),
    Effect.provideService(McpInvocationContext.McpInvocationContext, fullAccessClient),
    Effect.provideService(McpSchema.McpServerClient, mcpClient),
  );

describe("leo_local_models_run", () => {
  it.layer(server)("handler", (it) => {
    it.effect("reports a missing model as invalid, without pulling it", () =>
      Effect.gen(function* () {
        calls.answer.length = 0;
        calls.other.length = 0;
        const result = yield* callRun("missing:70b");
        expect(result.isError).toBe(true);
        expect(result.text).toContain("is not installed");
        expect(calls.answer).toEqual(["missing:70b"]);
        expect(calls.other).toEqual([]);
      }),
    );

    it.effect("runs an installed model and never pulls, stops or removes one", () =>
      Effect.gen(function* () {
        calls.answer.length = 0;
        calls.other.length = 0;
        const result = yield* callRun("installed:1b");
        expect(result.isError).toBe(false);
        expect(calls.answer).toEqual(["installed:1b"]);
        expect(calls.other).toEqual([]);
      }),
    );
  });
});

describe("leo_scribe_dictionary_add", () => {
  it.layer(server)("handler", (it) => {
    it.effect("writes one pair and logs the call", () =>
      Effect.gen(function* () {
        const logged: unknown[] = [];
        const logger = Logger.make(({ message }) => {
          logged.push(message);
        });
        const result = yield* callDictionaryAdd("Lite LLM", "LiteLLM").pipe(
          Effect.provide(Logger.layer([logger], { mergeWithExisting: false })),
        );
        expect(result.isError).toBe(false);
        expect(dictionaryWrites).toHaveLength(1);
        expect(JSON.stringify(logged)).toContain("leo_scribe_dictionary_add");
      }),
    );

    it.effect("keeps both words when two adds run at the same moment", () =>
      Effect.gen(function* () {
        savedDictionary = { replacements: [] };
        yield* Effect.all(
          [callDictionaryAdd("cloud code", "Claude Code"), callDictionaryAdd("jay son", "JSON")],
          {
            concurrency: 2,
          },
        );
        expect(JSON.stringify(savedDictionary)).toContain("Claude Code");
        expect(JSON.stringify(savedDictionary)).toContain("JSON");
      }),
    );
  });
});

describe("ActionToolkit surface", () => {
  it("exposes no pull or delete tool for local models", () => {
    const names = Object.keys(ActionToolkit.tools);
    expect(names.some((name) => /pull|remove|delete/i.test(name))).toBe(false);
  });
});
