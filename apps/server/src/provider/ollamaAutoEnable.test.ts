import { expect, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerSettings,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { HttpClient, HttpClientResponse } from "effect/http";

import * as Settings from "../serverSettings.ts";
import { enableWhenFound } from "./ollamaAutoEnable.ts";
import * as ProviderRegistry from "./ProviderRegistry.ts";

const OLLAMA = ProviderInstanceId.make("ollama");
const claude: ServerProvider = {
  instanceId: ProviderInstanceId.make("claudeAgent"),
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-26T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
};

const run = (options: {
  models: string[];
  claudeInstalled?: boolean;
  settings?: Partial<ServerSettings>;
}) =>
  Effect.gen(function* () {
    const done = yield* enableWhenFound();
    const settings = yield* Settings.ServerSettingsService;
    return { done, enabled: (yield* settings.getSettings).providerInstances[OLLAMA]?.enabled };
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Settings.ServerSettingsService.layerTest({
          ...DEFAULT_SERVER_SETTINGS,
          ...options.settings,
        }),
        Layer.mock(ProviderRegistry.ProviderRegistry)({
          getProviders: Effect.succeed([{ ...claude, installed: options.claudeInstalled ?? true }]),
        }),
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request) =>
            Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                Response.json({ models: options.models.map((name) => ({ name, model: name })) }),
              ),
            ),
          ),
        ),
      ),
    ),
  );

it.effect("turns the account on when Ollama has models", () =>
  Effect.gen(function* () {
    expect(yield* run({ models: ["gemma4:12b"] })).toEqual({ done: true, enabled: true });
  }),
);

it.effect("keeps looking while there are no models or no Claude tool", () =>
  Effect.gen(function* () {
    expect(yield* run({ models: [] })).toEqual({ done: false, enabled: undefined });
    expect(yield* run({ models: ["gemma4:12b"], claudeInstalled: false })).toEqual({
      done: false,
      enabled: undefined,
    });
  }),
);

it.effect("leaves an account that the user turned off", () =>
  Effect.gen(function* () {
    const off = { driver: ProviderDriverKind.make("ollama"), enabled: false };
    expect(
      yield* run({ models: ["gemma4:12b"], settings: { providerInstances: { [OLLAMA]: off } } }),
    ).toEqual({ done: true, enabled: false });
  }),
);
