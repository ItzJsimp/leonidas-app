import {
  AVAILABLE_CONNECTION_STATE,
  BearerConnectionTarget,
  PrimaryConnectionTarget,
  type SupervisorConnectionState,
} from "@t3tools/client-runtime/connection";
import type { EnvironmentCatalogState } from "@t3tools/client-runtime/state/connections";
import type { EnvironmentShellState } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import {
  createAllEnvironmentProjectSnapshotsReadyAtom,
  createAllEnvironmentShellsBootstrappedAtom,
} from "./shell";

const LOCAL = EnvironmentId.make("local");
const REMOTE = EnvironmentId.make("remote");

function shellState(status: EnvironmentShellState["status"]): EnvironmentShellState {
  return {
    status,
    snapshot:
      status === "empty"
        ? Option.none()
        : Option.some({
            schemaVersion: 1,
            snapshotSequence: 1,
            projects: [],
            threads: [],
            archivedThreads: [],
          }),
    error: Option.none(),
  };
}

function catalogState(environmentIds: readonly EnvironmentId[]): EnvironmentCatalogState {
  return {
    isReady: true,
    entries: new Map(
      environmentIds.map((environmentId) => [
        environmentId,
        {
          target:
            environmentId === LOCAL
              ? new PrimaryConnectionTarget({
                  environmentId,
                  label: environmentId,
                  httpBaseUrl: `https://${environmentId}.example.test`,
                  wsBaseUrl: `wss://${environmentId}.example.test`,
                })
              : new BearerConnectionTarget({
                  environmentId,
                  connectionId: environmentId,
                  label: environmentId,
                }),
          profile: Option.none(),
          enabled: true,
        },
      ]),
    ),
  };
}

function makeHarness(requiresPrimaryEnvironment = true) {
  const catalog = Atom.make<EnvironmentCatalogState>({ isReady: false, entries: new Map() });
  const shells = Atom.family((_environmentId: EnvironmentId) =>
    Atom.make<EnvironmentShellState>(shellState("empty")),
  );
  const ready = createAllEnvironmentProjectSnapshotsReadyAtom({
    catalogValueAtom: catalog,
    shellStateValueAtom: shells,
    requiresPrimaryEnvironment,
  });
  const registry = AtomRegistry.make();
  return { catalog, shells, ready, registry };
}

describe("project snapshot readiness", () => {
  it("does not clear a saved scope while the ready catalog is still empty", () => {
    const { catalog, ready, registry } = makeHarness();
    expect(registry.get(ready)).toBe(false);
    registry.set(catalog, catalogState([]));
    expect(registry.get(ready)).toBe(false);
    registry.dispose();
  });

  it("waits for primary discovery even if a persisted remote is already live", () => {
    const { catalog, shells, ready, registry } = makeHarness();
    registry.set(catalog, catalogState([REMOTE]));
    registry.set(shells(REMOTE), shellState("live"));
    expect(registry.get(ready)).toBe(false);

    registry.set(catalog, catalogState([LOCAL, REMOTE]));
    expect(registry.get(ready)).toBe(false);
    registry.set(shells(LOCAL), shellState("live"));
    expect(registry.get(ready)).toBe(true);
    registry.dispose();
  });

  it("allows a hosted client to load projects without a primary environment", () => {
    const { catalog, shells, ready, registry } = makeHarness(false);
    registry.set(catalog, catalogState([REMOTE]));
    expect(registry.get(ready)).toBe(false);
    registry.set(shells(REMOTE), shellState("live"));
    expect(registry.get(ready)).toBe(true);
    registry.dispose();
  });

  it("waits for live snapshots through offline startup and reconnect", () => {
    const { catalog, shells, ready, registry } = makeHarness();
    registry.set(catalog, catalogState([LOCAL, REMOTE]));
    registry.set(shells(LOCAL), shellState("live"));
    expect(registry.get(ready)).toBe(false);

    registry.set(shells(REMOTE), shellState("cached"));
    expect(registry.get(ready)).toBe(false);
    registry.set(shells(REMOTE), shellState("synchronizing"));
    expect(registry.get(ready)).toBe(false);
    registry.set(shells(REMOTE), shellState("live"));
    expect(registry.get(ready)).toBe(true);

    registry.set(shells(REMOTE), shellState("cached"));
    expect(registry.get(ready)).toBe(false);
    registry.set(shells(REMOTE), shellState("live"));
    expect(registry.get(ready)).toBe(true);
    registry.dispose();
  });

  it("stops waiting for an environment only when it leaves the catalog", () => {
    const { catalog, shells, ready, registry } = makeHarness();
    registry.set(catalog, catalogState([LOCAL, REMOTE]));
    registry.set(shells(LOCAL), shellState("live"));
    expect(registry.get(ready)).toBe(false);
    registry.set(catalog, catalogState([LOCAL]));
    expect(registry.get(ready)).toBe(true);
    registry.dispose();
  });
});

describe("allEnvironmentShellsBootstrappedAtom", () => {
  function makeBootstrapHarness(requiresPrimaryEnvironment = true) {
    const catalog = Atom.make<AsyncResult.AsyncResult<EnvironmentCatalogState>>(
      AsyncResult.initial(),
    );
    const shells = Atom.family((_environmentId: EnvironmentId) =>
      Atom.make<EnvironmentShellState>(shellState("empty")),
    );
    const connections = Atom.family((_environmentId: EnvironmentId) =>
      Atom.make<AsyncResult.AsyncResult<SupervisorConnectionState>>(
        AsyncResult.success(AVAILABLE_CONNECTION_STATE),
      ),
    );
    const bootstrapped = createAllEnvironmentShellsBootstrappedAtom({
      catalogAtom: catalog,
      shellStateValueAtom: shells,
      connectionStateAtom: connections,
      requiresPrimaryEnvironment: () => requiresPrimaryEnvironment,
    });
    const registry = AtomRegistry.make();
    return { catalog, shells, connections, bootstrapped, registry };
  }

  it("does not report bootstrapped while a required primary environment is missing from the catalog", () => {
    const { catalog, bootstrapped, registry } = makeBootstrapHarness(true);
    expect(registry.get(bootstrapped)).toBe(false);
    registry.set(catalog, AsyncResult.success(catalogState([])));
    expect(registry.get(bootstrapped)).toBe(false);
    registry.dispose();
  });

  it("reports bootstrapped immediately from a cached primary shell while still connecting", () => {
    const { catalog, shells, connections, bootstrapped, registry } = makeBootstrapHarness(true);
    registry.set(catalog, AsyncResult.success(catalogState([LOCAL])));
    registry.set(
      connections(LOCAL),
      AsyncResult.success({
        phase: "connecting",
        desired: true,
        attempt: 1,
        route: null,
        nextRetryAtEpochMs: null,
        error: null,
      } as unknown as SupervisorConnectionState),
    );
    expect(registry.get(bootstrapped)).toBe(false);

    registry.set(shells(LOCAL), shellState("cached"));
    expect(registry.get(bootstrapped)).toBe(true);
    registry.dispose();
  });

  it("allows hosted or local-disabled mode to bootstrap an empty catalog", () => {
    const { catalog, bootstrapped, registry } = makeBootstrapHarness(false);
    registry.set(catalog, AsyncResult.success(catalogState([])));
    expect(registry.get(bootstrapped)).toBe(true);
    registry.dispose();
  });

  it("does not report bootstrapped while an enabled environment is still in initial available state without a snapshot", () => {
    const { catalog, connections, bootstrapped, registry } = makeBootstrapHarness(true);
    registry.set(catalog, AsyncResult.success(catalogState([LOCAL])));
    // Initial placeholder stateAtom value before supervisor emits its first real phase.
    expect(registry.get(bootstrapped)).toBe(false);

    registry.set(connections(LOCAL), AsyncResult.initial());
    expect(registry.get(bootstrapped)).toBe(false);
    registry.dispose();
  });

  it("reports bootstrapped when an enabled environment settles offline or blocked without a snapshot", () => {
    const { catalog, connections, bootstrapped, registry } = makeBootstrapHarness(true);
    registry.set(catalog, AsyncResult.success(catalogState([LOCAL])));

    registry.set(
      connections(LOCAL),
      AsyncResult.success({
        ...AVAILABLE_CONNECTION_STATE,
        desired: true,
        phase: "backoff",
        attempt: 2,
      }),
    );
    expect(registry.get(bootstrapped)).toBe(false);

    registry.set(
      connections(LOCAL),
      AsyncResult.success({
        ...AVAILABLE_CONNECTION_STATE,
        desired: true,
        phase: "backoff",
        attempt: 3,
      }),
    );
    expect(registry.get(bootstrapped)).toBe(true);

    registry.set(
      connections(LOCAL),
      AsyncResult.success({
        ...AVAILABLE_CONNECTION_STATE,
        desired: true,
        phase: "offline",
      }),
    );
    expect(registry.get(bootstrapped)).toBe(true);

    registry.set(
      connections(LOCAL),
      AsyncResult.success({
        ...AVAILABLE_CONNECTION_STATE,
        desired: true,
        phase: "blocked",
      }),
    );
    expect(registry.get(bootstrapped)).toBe(true);
    registry.dispose();
  });
});
