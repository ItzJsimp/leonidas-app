// @effect-diagnostics globalFetch:off globalTimers:off globalTimersInEffect:off globalDate:off globalDateInEffect:off - Plain async adapter for the OpenRouter HTTP API, outside the orchestration runtime.
/**
 * The OpenRouter adapter for the Image Source interface. One key reaches many paid image models.
 * It lists the models that make an image from text, shows a price per image, and checks the spend
 * caps before each paid run. Model ids carry the prefix `openrouter:` so they never clash with local ids.
 */
import type { ImageModel } from "@t3tools/contracts";

import type {
  GeneratedImage,
  GenerateHooks,
  GenerateRequest,
  ImageSource,
  SourceStatus,
} from "./imageSource.ts";
import type { SpendLedger } from "./spendLedger.ts";

export const OPENROUTER_PREFIX = "openrouter:";
const BASE_URL = "https://openrouter.ai/api/v1";
const LIST_TTL_MS = 60 * 60_000;
const REQUEST_TIMEOUT_MS = 180_000;
const PRICE_TIMEOUT_MS = 4_000;
const PRICE_PARALLEL = 6;
const RETRY_AFTER_FAIL_MS = 30_000;
/** Price used for a cap check when a model lists none, so the cap still holds. */
const UNKNOWN_PRICE_USD = 0.1;

interface ParamRange {
  readonly type?: string;
  readonly values?: ReadonlyArray<string>;
  readonly min?: number;
  readonly max?: number;
}
interface ApiModel {
  readonly id: string;
  readonly name: string;
  readonly endpoints?: string;
  readonly architecture?: { readonly output_modalities?: ReadonlyArray<string> };
  readonly supported_parameters?: Record<string, ParamRange | undefined>;
}
interface Listed {
  readonly apiId: string;
  readonly model: ImageModel;
  readonly aspectRatios: ReadonlyArray<string>;
  readonly resolutions: ReadonlyArray<string>;
  readonly seed: boolean;
  readonly maxReferences: number;
}

export interface OpenRouterOptions {
  readonly apiKey: () => string | null;
  readonly ledger: SpendLedger;
  readonly fetch?: typeof fetch;
  readonly baseUrl?: string;
  /** False keeps the list from loading in the background. The default is true. */
  readonly enabled?: () => boolean;
  /** Called when a background refresh brings a new model list. */
  readonly onModelsChange?: () => void;
}
export interface OpenRouterSource extends ImageSource {
  /** Resolves when the first model list has arrived (or failed). */
  readonly ready: () => Promise<void>;
  /** Estimated price of one image, or the fallback price when the model lists none. */
  readonly priceOf: (modelId: string) => number;
}

/** The supported ratio whose shape is closest to width by height. */
export function closestAspectRatio(
  width: number,
  height: number,
  supported: ReadonlyArray<string>,
): string | null {
  const target = Math.log(width / height);
  let best: string | null = null;
  let bestGap = Infinity;
  for (const ratio of supported) {
    const [w, h] = ratio.split(":").map(Number);
    if (!w || !h) continue;
    const gap = Math.abs(Math.log(w / h) - target);
    if (gap < bestGap) {
      best = ratio;
      bestGap = gap;
    }
  }
  return best;
}

const pngSize = (bytes: Uint8Array) =>
  bytes.length > 24 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    ? {
        width: new DataView(bytes.buffer, bytes.byteOffset).getUint32(16),
        height: new DataView(bytes.buffer, bytes.byteOffset).getUint32(20),
      }
    : null;

const cleanName = (name: string) => name.replace(/^[^:]{2,40}:\s*/, "");

export function createOpenRouterSource(options: OpenRouterOptions): OpenRouterSource {
  const call = options.fetch ?? fetch;
  const base = options.baseUrl ?? BASE_URL;
  let cache: { at: number; models: ReadonlyArray<Listed> } | null = null;
  let loading: Promise<void> | null = null;
  let failedAt = 0;
  const prices = new Map<string, number>();

  const fillPrices = async (models: ReadonlyArray<ApiModel>) => {
    const queue = models.filter((m) => m.endpoints);
    const worker = async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        try {
          const res = await call(new URL(m.endpoints!, base).href, {
            signal: AbortSignal.timeout(PRICE_TIMEOUT_MS),
          });
          const body = (await res.json()) as {
            endpoints?: ReadonlyArray<{
              pricing?: ReadonlyArray<{ billable?: string; cost_usd?: number; variant?: string }>;
            }>;
          };
          const lines = (body.endpoints?.[0]?.pricing ?? []).filter(
            (p) => p.billable === "output_image" && typeof p.cost_usd === "number",
          );
          const line = lines.find((p) => p.variant?.toLowerCase() === "1k") ?? lines[0];
          if (line?.cost_usd !== undefined) prices.set(m.id, line.cost_usd);
        } catch {
          // A model without a price keeps the fallback price in cap checks and shows no price.
        }
      }
    };
    await Promise.all(Array.from({ length: PRICE_PARALLEL }, worker));
  };

  const fetchList = async () => {
    try {
      const res = await call(`${base}/images/models`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { data?: ReadonlyArray<ApiModel> };
      // Text-to-image models only: they output PNG and do not need a source image.
      const usable = (body.data ?? []).filter((m) => {
        const p = m.supported_parameters ?? {};
        return (
          (m.architecture?.output_modalities ?? ["image"]).includes("image") &&
          (p["input_references"]?.min ?? 0) === 0 &&
          (p["output_format"]?.values ?? []).includes("png")
        );
      });
      await fillPrices(usable);
      const models = usable.map((m): Listed => {
        const p = m.supported_parameters ?? {};
        const price = prices.get(m.id);
        return {
          apiId: m.id,
          aspectRatios: p["aspect_ratio"]?.values ?? [],
          resolutions: p["resolution"]?.values ?? [],
          seed: p["seed"]?.type === "boolean",
          maxReferences: p["input_references"]?.max ?? 0,
          model: {
            id: `${OPENROUTER_PREFIX}${m.id}`,
            sourceId: "openrouter",
            label: cleanName(m.name),
            sizeLabel: "Cloud",
            typicalSeconds: 15,
            licence: "Paid cloud service",
            commercialUse: "check",
            ...(price === undefined ? {} : { priceUsd: price }),
          },
        };
      });
      cache = { at: Date.now(), models };
    } catch {
      failedAt = Date.now();
    }
  };
  const refresh = () => {
    loading ??= fetchList().finally(() => {
      loading = null;
      options.onModelsChange?.();
    });
    return loading;
  };
  /** Never waits for the network: the cached list now, and a background refresh when it is old. */
  const load = (): ReadonlyArray<Listed> => {
    const stale = !cache || Date.now() - cache.at >= LIST_TTL_MS;
    if (stale && (options.enabled?.() ?? true) && Date.now() - failedAt > RETRY_AFTER_FAIL_MS) {
      void refresh();
    }
    return cache?.models ?? [];
  };

  const find = async (modelId: string) => {
    if (!cache) await refresh();
    return cache?.models.find((m) => m.apiId === modelId.replace(OPENROUTER_PREFIX, ""));
  };
  const priceOf = (modelId: string) =>
    prices.get(modelId.replace(OPENROUTER_PREFIX, "")) ?? UNKNOWN_PRICE_USD;

  const failure = async (res: Response) => {
    const detail = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)
      ?.error?.message;
    if (res.status === 401)
      return "OpenRouter did not accept the key. Check it in Images settings.";
    if (res.status === 402) return "OpenRouter says the account has no credit left.";
    if (res.status === 429)
      return "OpenRouter says there are too many requests. Wait a moment and try again.";
    return `OpenRouter could not make the image (HTTP ${res.status})${detail ? `: ${detail}` : ""}.`;
  };

  return {
    id: "openrouter",
    label: "OpenRouter",
    address: () => base,
    priceOf,
    ready: async () => {
      if (!cache) await refresh();
    },
    listModels: async () => load().map((m) => m.model),
    status: async (): Promise<SourceStatus> =>
      options.apiKey() === null
        ? {
            online: false,
            message: "Add your OpenRouter key in Images settings to use cloud models.",
          }
        : { online: true, message: null },
    interrupt: async () => undefined,
    generate: async (request: GenerateRequest, hooks?: GenerateHooks): Promise<GeneratedImage> => {
      const key = options.apiKey();
      if (key === null) throw new Error("Add your OpenRouter key in Images settings first.");
      const listed = await find(request.modelId);
      if (!listed) throw new Error("OpenRouter does not list this model now.");
      if (request.maskImage)
        throw new Error("Cloud models cannot use the brush yet. Pick a local model.");
      if (request.referenceImage && listed.maxReferences === 0)
        throw new Error("This model cannot edit images.");
      const estimate = priceOf(request.modelId);
      const blocked = options.ledger.check(estimate);
      if (blocked !== null) throw new Error(blocked);

      const aspect =
        request.width && request.height
          ? closestAspectRatio(request.width, request.height, listed.aspectRatios)
          : null;
      const body = {
        model: listed.apiId,
        prompt: request.prompt,
        response_format: "b64_json",
        output_format: "png",
        ...(aspect ? { aspect_ratio: aspect } : {}),
        ...(listed.resolutions.some((r) => r.toLowerCase() === "1k") ? { resolution: "1K" } : {}),
        ...(listed.seed ? { seed: request.seed } : {}),
        ...(request.referenceImage
          ? {
              input_references: [
                {
                  type: "image_url",
                  image_url: {
                    url: `data:image/png;base64,${Buffer.from(request.referenceImage).toString("base64")}`,
                  },
                },
              ],
            }
          : {}),
      };
      // shortcut: one synchronous call with a 3 minute limit, upgrade to /images/jobs polling if slow models time out.
      const signal = hooks?.signal
        ? AbortSignal.any([hooks.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
        : AbortSignal.timeout(REQUEST_TIMEOUT_MS);
      const res = await call(`${base}/images`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw new Error(await failure(res));
      const json = (await res.json()) as {
        data?: ReadonlyArray<{ b64_json?: string; url?: string; media_type?: string }>;
        usage?: { cost?: number };
      };
      const first = json.data?.[0];
      // The bill is real once the image exists, so record it before a download or format check fails.
      const billed = typeof json.usage?.cost === "number" ? json.usage.cost : null;
      const cost = billed ?? estimate;
      if (billed !== null || first) options.ledger.record(cost);
      if (!first) throw new Error("OpenRouter sent no image.");
      let bytes: Uint8Array;
      if (first.b64_json) bytes = Buffer.from(first.b64_json, "base64");
      else if (first.url)
        bytes = new Uint8Array(await (await call(first.url, { signal })).arrayBuffer());
      else throw new Error("OpenRouter sent no image.");
      if (!pngSize(bytes)) throw new Error("OpenRouter sent a picture that is not a PNG file.");
      hooks?.onProgress?.(1, 1);
      const size = pngSize(bytes)!;
      return {
        bytes,
        mimeType: "image/png",
        sourceId: "openrouter",
        costUsd: cost,
        settings: { ...size, ...(aspect ? { aspectRatio: aspect } : {}), costUsd: cost },
      };
    },
  };
}
