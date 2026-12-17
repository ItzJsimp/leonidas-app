/**
 * The latest provider snapshots for the native spawn gate. The gate sits below the provider
 * registry, so the registry cannot be its dependency. The server fills this list instead.
 */
import type { ServerProvider } from "@t3tools/contracts";

let latest: ReadonlyArray<ServerProvider> = [];

export const recordProviders = (providers: ReadonlyArray<ServerProvider>): void => {
  latest = providers;
};

export const latestProviders = (): ReadonlyArray<ServerProvider> => latest;
