import type { ExecutionEnvironmentDescriptor } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { environmentEndpointUrl } from "./endpoint.ts";
import { executeEnvironmentHttpRequest, makeEnvironmentHttpApiGroupClient } from "../rpc/http.ts";

const DEFAULT_REMOTE_REQUEST_TIMEOUT_MS = 10_000;
const DESCRIPTOR_CACHE_TTL_MS = 5_000;
const DESCRIPTOR_CACHE_MAX_ENTRIES = 16;

interface CachedDescriptorEntry {
  readonly value: ExecutionEnvironmentDescriptor;
  readonly expiresAt: number;
}

const descriptorCache = new Map<string, CachedDescriptorEntry>();
const inFlightDescriptors = new Map<
  string,
  Deferred.Deferred<ExecutionEnvironmentDescriptor, boolean>
>();

// Tests reuse one URL with different answers, so each test starts with an empty cache.
export function clearEnvironmentDescriptorCache(): void {
  descriptorCache.clear();
  inFlightDescriptors.clear();
}

function rememberDescriptor(key: string, value: ExecutionEnvironmentDescriptor, now: number): void {
  if (descriptorCache.size >= DESCRIPTOR_CACHE_MAX_ENTRIES && !descriptorCache.has(key)) {
    const oldest = descriptorCache.keys().next().value;
    if (oldest !== undefined) descriptorCache.delete(oldest);
  }
  descriptorCache.set(key, { value, expiresAt: now + DESCRIPTOR_CACHE_TTL_MS });
}

export const fetchRemoteEnvironmentDescriptor = Effect.fn(
  "clientRuntime.environment.fetchRemoteEnvironmentDescriptor",
)(function* (input: { readonly httpBaseUrl: string; readonly timeoutMs?: number }) {
  const url = environmentEndpointUrl(input.httpBaseUrl, "/.well-known/t3/environment");
  const now = yield* Clock.currentTimeMillis;
  const cached = descriptorCache.get(url);
  if (cached !== undefined && cached.expiresAt > now) {
    return cached.value;
  }
  if (cached !== undefined) {
    descriptorCache.delete(url);
  }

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
      Clock.currentTimeMillis.pipe(
        Effect.flatMap((completedAt) => {
          rememberDescriptor(url, descriptor, completedAt);
          if (inFlightDescriptors.get(url) === deferred) {
            inFlightDescriptors.delete(url);
          }
          return Deferred.succeed(deferred, descriptor);
        }),
      ),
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
