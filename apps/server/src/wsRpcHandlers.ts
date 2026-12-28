import { WsRpcGroup } from "@t3tools/contracts";
import * as Context from "effect/Context";
import type * as Crypto from "effect/Crypto";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import type * as SqlClient from "effect/sql/SqlClient";

import type * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import type * as ServerConfig from "./config.ts";
import type * as TraceDiagnostics from "./diagnostics/TraceDiagnostics.ts";
import { RpcInstrumentation } from "./observability/RpcInstrumentation.ts";
import type * as Orchestrator from "./orchestration-v2/Orchestrator.ts";
import type * as ProjectStore from "./orchestration-v2/ProjectStore.ts";
import type * as ThreadManagementService from "./orchestration-v2/ThreadManagementService.ts";
import type * as OrchestrationEventStore from "./persistence/OrchestrationEventStore.ts";
import type * as ProjectEnrichmentService from "./project/ProjectEnrichmentService.ts";
import type * as ProjectFaviconResolver from "./project/ProjectFaviconResolver.ts";
import type * as ProjectService from "./project/ProjectService.ts";
import type * as WorkspacePaths from "./workspace/WorkspacePaths.ts";

export type HandlerMap<Rpcs extends Rpc.Any, Services> = {
  readonly [Current in Rpcs as Current["_tag"]]: Rpc.ToHandlerFn<Current, Services>;
};

type HandlerEntries<Rpcs extends Rpc.Any> = {
  readonly [Tag in Rpcs["_tag"]]: Rpc.Handler<Tag>;
}[Rpcs["_tag"]];

// RpcGroup.toHandlers repeatedly distributes the full RPC union to infer requirements.
// The large WebSocket group exceeds the compiler's depth limit. Check requirements at
// the handler map instead, then use the same registration and context capture algorithm.
export const makeHandlerContext = <Rpcs extends Rpc.Any, Services>(
  group: RpcGroup.RpcGroup<Rpcs>,
  handlers: HandlerMap<Rpcs, Services>,
): Effect.Effect<Context.Context<HandlerEntries<Rpcs>>, never, Services> =>
  Effect.gen(function* () {
    const context = yield* Effect.context<Services>();
    const entries = new Map<string, unknown>();
    for (const rpc of group.requests.values()) {
      const tag: Rpcs["_tag"] = rpc._tag;
      entries.set(rpc.key, { tag, handler: handlers[tag], context });
    }
    return Context.makeUnsafe<HandlerEntries<Rpcs>>(entries);
  });

// Middleware added later wraps middleware added earlier, so instrumentation wraps authorization.
export const ServerWsRpcGroup = WsRpcGroup.middleware(RpcInstrumentation);
export type WsRpcHandlerServices =
  | Crypto.Crypto
  | FileSystem.FileSystem
  | OrchestrationEventStore.OrchestrationEventStore
  | Orchestrator.OrchestratorV2
  | Path.Path
  | ProjectEnrichmentService.ProjectEnrichmentService
  | ProjectFaviconResolver.ProjectFaviconResolver
  | ProjectService.ProjectService
  | ProjectStore.ProjectStoreV2
  | ServerConfig.ServerConfig
  | ServerSecretStore.ServerSecretStore
  | SqlClient.SqlClient
  | ThreadManagementService.ThreadManagementService
  | TraceDiagnostics.TraceDiagnostics
  | WorkspacePaths.WorkspacePaths;
export type WsRpcHandlers = HandlerMap<
  RpcGroup.Rpcs<typeof ServerWsRpcGroup>,
  WsRpcHandlerServices
>;

/**
 * The calls of one feature, named by their tag prefix, for example `mail.${string}`. A call that
 * the contracts add under that prefix must get its handler in the feature's own file.
 */
export type FeatureRpcHandlers<Tag extends string> = Pick<
  WsRpcHandlers,
  Extract<keyof WsRpcHandlers, Tag>
>;
