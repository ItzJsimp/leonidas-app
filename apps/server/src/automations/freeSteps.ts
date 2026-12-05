import { OPENROUTER_DRIVER_KIND } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as VoiceKeyStore from "../scribe/VoiceKeyStore.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import type { FreeStep } from "./freeChat.ts";

/** Groq model Auto-pick skills uses by default (`composerAutoPickGroqModel`). */
const GROQ_FREE_MODEL = "qwen/qwen3.8-27b";

/**
 * Reads the services once and returns an effect that lists the free chat steps the user has set
 * up: the OpenRouter free router when a key is saved for chat, then Groq on the Scribe key.
 * An empty list means no free engine is set up.
 */
export const makeFreeStepsReader = Effect.gen(function* () {
  const settingsService = yield* ServerSettingsService;
  const voiceKeys = yield* Effect.serviceOption(VoiceKeyStore.VoiceKeyStore);
  return Effect.gen(function* () {
    const steps: FreeStep[] = [];
    const settings = yield* settingsService.getSettings.pipe(Effect.option);
    if (Option.isSome(settings)) {
      for (const instance of Object.values(settings.value.providerInstances)) {
        // The free router bills $0, so a key saved for chat serves even when chat use is off.
        if (instance.driver !== OPENROUTER_DRIVER_KIND) continue;
        const key = (instance.config as { apiKey?: unknown } | undefined)?.apiKey;
        if (typeof key === "string" && key.trim()) {
          steps.push({ engine: "openrouter", model: "openrouter/free", key: key.trim() });
          break;
        }
      }
    }
    if (Option.isSome(voiceKeys)) {
      const groq = yield* voiceKeys.value.get.pipe(
        Effect.orElseSucceed(() => Option.none<string>()),
      );
      if (Option.isSome(groq))
        steps.push({ engine: "groq", model: GROQ_FREE_MODEL, key: groq.value });
    }
    return steps;
  });
});
