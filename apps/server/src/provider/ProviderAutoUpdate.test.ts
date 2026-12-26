import { describe, expect, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerSettings,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import { makeProviderMaintenanceCapabilities } from "@t3tools/provider-core/server/maintenanceResolver";

import * as Settings from "../serverSettings.ts";
import * as ProviderAutoUpdate from "./ProviderAutoUpdate.ts";
import * as ProviderMaintenanceRunner from "./providerMaintenanceRunner.ts";
import * as ProviderRegistry from "./ProviderRegistry.ts";

const DRIVER = ProviderDriverKind.make("codex");
const DAY = "24 hours";

function harness(options: { settings?: Partial<ServerSettings>; canUpdate?: boolean } = {}) {
  const state = { latest: "2.0.0", busy: false, installs: [] as string[], finished: 0 };
  const provider = (): ServerProvider => ({
    instanceId: ProviderInstanceId.make("codex"),
    driver: DRIVER,
    enabled: true,
    installed: true,
    version: "1.0.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-12-26T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
    versionAdvisory: {
      status: "behind_latest",
      currentVersion: "1.0.0",
      latestVersion: state.latest,
      updateCommand: null,
      canUpdate: options.canUpdate ?? true,
      checkedAt: null,
      message: null,
    },
    ...(state.finished > 0
      ? {
          updateState: {
            status: "failed" as const,
            startedAt: null,
            finishedAt: `try ${state.finished}`,
            message: null,
            output: null,
          },
        }
      : {}),
  });
  const layer = Layer.mergeAll(
    Settings.ServerSettingsService.layerTest({
      ...DEFAULT_SERVER_SETTINGS,
      ...options.settings,
    }),
    Layer.mock(ProviderRegistry.ProviderRegistry)({
      getProviders: Effect.sync(() => [provider()]),
      refresh: () => Effect.sync(() => [provider()]),
      getProviderMaintenanceCapabilitiesForInstance: () =>
        Effect.succeed(
          makeProviderMaintenanceCapabilities({
            provider: DRIVER,
            packageName: "@openai/codex",
            updateExecutable: "npm",
            updateArgs: ["install", "-g", "@openai/codex@latest"],
            updateLockKey: "npm-global",
          }),
        ),
    }),
    Layer.mock(ProviderMaintenanceRunner.ProviderMaintenanceRunner)({
      updateProvider: (target) =>
        Effect.gen(function* () {
          const canStart = typeof target === "string" ? undefined : target.canStart;
          if (!canStart || (yield* canStart(state.latest))) {
            state.installs.push(state.latest);
            state.finished += 1;
          }
          return { providers: [provider()] };
        }),
    }),
  );
  let seen: ProviderAutoUpdate.SeenReleases = {};
  const sweep = Effect.gen(function* () {
    seen = yield* ProviderAutoUpdate.sweep(
      Effect.sync(() => state.busy),
      seen,
    );
  }).pipe(Effect.provide(layer));
  return { state, sweep };
}

describe("ProviderAutoUpdate.sweep", () => {
  it.effect("installs a release only after a day as the latest, and tries a failed one twice", () =>
    Effect.gen(function* () {
      const { state, sweep } = harness();
      yield* sweep;
      expect(state.installs).toEqual([]);
      state.latest = "2.0.1";
      yield* TestClock.adjust(DAY);
      yield* sweep;
      expect(state.installs).toEqual([]);
      for (let day = 0; day < 4; day++) {
        yield* TestClock.adjust(DAY);
        yield* sweep;
      }
      expect(state.installs).toEqual(["2.0.1", "2.0.1"]);
    }),
  );

  it.effect("waits while any server on the computer works", () =>
    Effect.gen(function* () {
      const { state, sweep } = harness();
      yield* sweep;
      yield* TestClock.adjust(DAY);
      state.busy = true;
      yield* sweep;
      expect(state.installs).toEqual([]);
      state.busy = false;
      yield* sweep;
      expect(state.installs).toEqual(["2.0.0"]);
    }),
  );

  it.effect.each([
    { name: "the setting is off", settings: { autoUpdateProviders: false }, canUpdate: true },
    { name: "the tool was installed by hand", settings: {}, canUpdate: false },
  ])("does nothing when $name", ({ settings, canUpdate }) =>
    Effect.gen(function* () {
      const { state, sweep } = harness({ settings, canUpdate });
      yield* sweep;
      yield* TestClock.adjust(DAY);
      yield* sweep;
      expect(state.installs).toEqual([]);
    }),
  );
});
