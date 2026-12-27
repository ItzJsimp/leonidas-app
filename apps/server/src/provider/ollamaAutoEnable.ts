import { defaultInstanceIdForDriver, OLLAMA_DRIVER_KIND } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { forkParked } from "../serverActivation.ts";
import * as Settings from "../serverSettings.ts";
import { DEFAULT_OLLAMA_URL, fetchOllamaModels } from "./ollamaModelCatalog.ts";
import * as ProviderRegistry from "./ProviderRegistry.ts";

const INSTANCE_ID = defaultInstanceIdForDriver(OLLAMA_DRIVER_KIND);

/**
 * Turns the Ollama account on once models are found. It writes the account, so a later "off" by
 * the user stays. Returns true when there is nothing left to do.
 */
export const enableWhenFound = Effect.fn("ollamaAutoEnable.enableWhenFound")(function* () {
  const settings = yield* Settings.ServerSettingsService;
  if ((yield* settings.getSettings).providerInstances[INSTANCE_ID] !== undefined) return true;
  // The account runs its models through the Claude tool, so it cannot work without it.
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const providers = yield* registry.getProviders;
  if (!providers.some((provider) => provider.driver === "claudeAgent" && provider.installed))
    return false;
  if ((yield* fetchOllamaModels(DEFAULT_OLLAMA_URL)).length === 0) return false;
  yield* settings.updateProviderInstance({
    operation: "create",
    instanceId: INSTANCE_ID,
    instance: { driver: OLLAMA_DRIVER_KIND, enabled: true },
  });
  return true;
});

export const layer = Layer.effectDiscard(
  forkParked(
    // An unreachable Ollama is the normal case on most computers, so a failed look is not logged.
    enableWhenFound().pipe(
      Effect.orElseSucceed(() => false),
      Effect.tap((done) => (done ? Effect.void : Effect.sleep("10 minutes"))),
      Effect.repeat({ until: (done) => done }),
    ),
  ),
);
