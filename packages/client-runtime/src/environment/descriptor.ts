import type { ExecutionEnvironmentDescriptor } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { environmentEndpointUrl } from "./endpoint.ts";
import { executeEnvironmentHttpRequest, makeEnvironmentHttpApiGroupClient } from "../rpc/http.ts";

const DEFAULT_REMOTE_REQUEST_TIMEOUT_MS = 10_000;

// Requests made at the same moment share one answer. A finished answer is never kept:
// every caller uses the descriptor to decide which machine answers at an address, so a
// remembered answer would let a different machine pass as the saved one.
const inFlightDescriptors = new Map<
  string,
  Deferred.Deferred<ExecutionEnvironmentDescriptor, boolean>
>();

export const fetchRemoteEnvironmentDescriptor = Effect.fn(
  "clientRuntime.environment.fetchRemoteEnvironmentDescriptor",
)(function* (input: { readonly httpBaseUrl: string; readonly timeoutMs?: number }) {
  const url = environmentEndpointUrl(input.httpBaseUrl, "/.well-known/t3/environment");

  const existing = inFlightDescriptors.get(url);
  if (existing !== undefined) {
    const exit = yield* Effect.exit(Deferred.await(existing));
    if (Exit.isSuccess(exit)) {
      return exit.value;
    }
  }

  const deferred = yield* Deferred.make<ExecutionEnvironmentDescriptor, boolean>();
  inFlightDescriptors.set(url, deferred);

  const client = yield* makeEnvironmentHttpApiGroupClient(input.httpBaseUrl, "metadata");
  return yield* executeEnvironmentHttpRequest(
    url,
    input.timeoutMs ?? DEFAULT_REMOTE_REQUEST_TIMEOUT_MS,
    client.descriptor(),
  ).pipe(
    Effect.tap((descriptor) =>
      Effect.suspend(() => {
        if (inFlightDescriptors.get(url) === deferred) {
          inFlightDescriptors.delete(url);
        }
        return Deferred.succeed(deferred, descriptor);
      }),
    ),
    Effect.tapError(() =>
      Effect.suspend(() => {
        if (inFlightDescriptors.get(url) === deferred) {
          inFlightDescriptors.delete(url);
        }
        return Deferred.fail(deferred, true);
      }),
    ),
    Effect.onInterrupt(() =>
      Effect.suspend(() => {
        if (inFlightDescriptors.get(url) === deferred) {
          inFlightDescriptors.delete(url);
        }
        return Deferred.interrupt(deferred);
      }),
    ),
  );
});
