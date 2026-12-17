/**
 * Routes each image to the source that owns its model. Local models go to the local source.
 * Models with the `openrouter:` prefix go to OpenRouter. The status stays the local one, because
 * the Setup card is about the computer. Cloud setup has its own state.
 */
import type { ImageSource } from "./imageSource.ts";
import { OPENROUTER_PREFIX } from "./openRouterSource.ts";

export function combineSources(local: ImageSource, cloud: ImageSource): ImageSource {
  const isCloud = (modelId: string) => modelId.startsWith(OPENROUTER_PREFIX);
  return {
    id: local.id,
    label: local.label,
    address: local.address,
    status: local.status,
    listModels: async () => [...(await local.listModels()), ...(await cloud.listModels())],
    generate: (request, hooks) =>
      isCloud(request.modelId) ? cloud.generate(request, hooks) : local.generate(request, hooks),
    interrupt: async () => {
      await Promise.all([local.interrupt().catch(() => undefined), cloud.interrupt()]);
    },
    // A cloud model never loads or frees graphics memory on this computer.
    freeMemory: async (nextModelId) => {
      if (nextModelId !== undefined && isCloud(nextModelId)) return;
      await local.freeMemory?.(nextModelId);
    },
  };
}
