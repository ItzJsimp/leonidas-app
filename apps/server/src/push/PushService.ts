// @effect-diagnostics nodeBuiltinImport:off - the state folder path is joined once at start.
import { type OrchestrationV2DomainEvent, PushError } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as NodePath from "node:path";

import * as ServerConfig from "../config.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { forkParked } from "../serverActivation.ts";
import { isPushEndpoint, makePushStore } from "./webPush.ts";

/** Two alerts closer than this become one; a burst of questions must not buzz the phone ten times. */
const MIN_GAP_MS = 10_000;

export class PushService extends Context.Service<
  PushService,
  {
    readonly publicKey: Effect.Effect<string>;
    readonly subscribe: (endpoint: string, remove: boolean) => Effect.Effect<void, PushError>;
  }
>()("t3/push/PushService") {}

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const engine = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const store = makePushStore(
    NodePath.join(config.stateDir, "push"),
    fetch,
    () => Date.now(),
    (host, status) =>
      Effect.runFork(Effect.logWarning("push service refused an alert", { host, status })),
  );
  const alerted = new Set<string>();
  let lastAt = 0;

  const alert = Effect.fnUntraced(function* (key: string) {
    if (store.count() === 0 || alerted.has(key)) return;
    alerted.add(key);
    if (alerted.size > 500) alerted.delete(alerted.values().next().value!);
    const at = yield* Clock.currentTimeMillis;
    if (at - lastAt < MIN_GAP_MS) return;
    lastAt = at;
    yield* Effect.promise(() => store.notify());
  });

  // Runs for every domain event; most return at once.
  const handle = Effect.fnUntraced(function* (event: OrchestrationV2DomainEvent) {
    if (store.count() === 0) return;
    if (event.type === "runtime-request.updated") {
      const { kind, status, id } = event.payload;
      if (status !== "pending" || kind === "dynamic_tool_call" || kind === "auth_refresh") return;
      // A helper chat's question goes to the chat that started it first.
      const thread = yield* projections.getThread(event.threadId);
      if (thread.lineage.parentThreadId !== null) return;
      yield* alert(`request:${id}`);
    } else if (event.type === "run.updated" && event.payload.status === "failed") {
      yield* alert(`run:${event.payload.id}`);
    }
  });

  yield* forkParked(
    Stream.runForEach(engine.streamDomainEvents, (event) =>
      handle(event).pipe(
        Effect.catchCause((cause) => Effect.logWarning("push alert failed", { cause })),
      ),
    ).pipe(Effect.catchCause((cause) => Effect.logWarning("push event stream failed", { cause }))),
  );

  return {
    publicKey: Effect.succeed(store.publicKey),
    subscribe: (endpoint, remove) =>
      remove
        ? Effect.sync(() => store.remove(endpoint))
        : isPushEndpoint(endpoint)
          ? Effect.sync(() => store.add(endpoint))
          : Effect.fail(new PushError({ message: "That is not a push address." })),
  } satisfies PushService["Service"];
});

export const layer = Layer.effect(PushService, make);
