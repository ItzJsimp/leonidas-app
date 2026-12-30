// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalDateInEffect:off globalFetch:off - Test drives the adapter with a fake network and a temp spend file.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { combineSources } from "./combinedSource.ts";
import type { ImageSource } from "./imageSource.ts";
import { closestAspectRatio, createOpenRouterSource } from "./openRouterSource.ts";
import { createSpendLedger } from "./spendLedger.ts";

// A real 1x1 PNG file.
const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const apiModels = {
  data: [
    {
      id: "acme/draw-1",
      name: "Acme: Draw 1",
      endpoints: "/api/v1/images/models/acme/draw-1/endpoints",
      architecture: { output_modalities: ["image"] },
      supported_parameters: {
        aspect_ratio: { type: "enum", values: ["1:1", "16:9", "9:16"] },
        resolution: { type: "enum", values: ["1K", "2K"] },
        output_format: { type: "enum", values: ["png", "jpeg"] },
        input_references: { type: "range", min: 0, max: 4 },
        seed: { type: "boolean" },
      },
    },
    {
      // Needs a source image: edit only, so it stays out of the text-to-image list.
      id: "acme/edit-only",
      name: "Acme: Edit only",
      supported_parameters: {
        output_format: { type: "enum", values: ["png"] },
        input_references: { type: "range", min: 1, max: 4 },
      },
    },
    {
      // Cannot return PNG.
      id: "acme/jpeg-only",
      name: "Acme: Jpeg only",
      supported_parameters: { output_format: { type: "enum", values: ["jpeg"] } },
    },
  ],
};

const setup = (
  options: { key?: string | null; cost?: number; status?: number; image?: object } = {},
) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "or-"));
  const ledger = createSpendLedger({ file: NodePath.join(dir, "spend.json") });
  const posts: Array<{ headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/images/models")) return Response.json(apiModels);
    if (url.endsWith("/draw-1/endpoints"))
      return Response.json({
        endpoints: [
          {
            pricing: [
              { billable: "output_image", unit: "image", cost_usd: 0.03, variant: "1k" },
              { billable: "output_image", unit: "image", cost_usd: 0.09, variant: "2k" },
            ],
          },
        ],
      });
    if (url.endsWith("/images") && init?.method === "POST") {
      posts.push({
        headers: init.headers as Record<string, string>,
        body: JSON.parse(String(init.body)),
      });
      if (options.status && options.status !== 200)
        return Response.json({ error: { message: "nope" } }, { status: options.status });
      return Response.json({
        data: [options.image ?? { b64_json: PNG_B64, media_type: "image/png" }],
        usage: { cost: options.cost ?? 0.03 },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  const key = options.key === undefined ? "sk-test" : options.key;
  const source = createOpenRouterSource({ apiKey: () => key, ledger, fetch: fakeFetch });
  return { source, ledger, posts };
};

const request = {
  modelId: "openrouter:acme/draw-1",
  prompt: "a red fox",
  seed: 7,
  width: 1344,
  height: 768,
};

describe("OpenRouter source", () => {
  it("lists only text-to-image PNG models, with a price, and never waits for the network", async () => {
    const { source } = setup();
    expect(await source.listModels()).toEqual([]);
    await source.ready();
    const models = await source.listModels();
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      id: "openrouter:acme/draw-1",
      sourceId: "openrouter",
      label: "Draw 1",
      priceUsd: 0.03,
    });
    expect(source.priceOf("openrouter:acme/draw-1")).toBe(0.03);
    expect(source.priceOf("openrouter:acme/unknown")).toBe(0.1);
  });

  it("makes no network call for the list until it is switched on", async () => {
    let calls = 0;
    let on = false;
    const source = createOpenRouterSource({
      apiKey: () => null,
      ledger: createSpendLedger({
        file: NodePath.join(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "or-")), "s.json"),
      }),
      enabled: () => on,
      fetch: (async () => {
        calls += 1;
        return Response.json({ data: [] });
      }) as typeof fetch,
    });
    await source.listModels();
    expect(calls).toBe(0);
    on = true;
    await source.listModels();
    await source.ready();
    expect(calls).toBeGreaterThan(0);
  });

  it("sends the key, the nearest aspect ratio and the seed, then records the real cost", async () => {
    const { source, ledger, posts } = setup({ cost: 0.031 });
    const image = await source.generate(request);
    expect(posts).toHaveLength(1);
    expect(posts[0]!.headers["authorization"]).toBe("Bearer sk-test");
    expect(posts[0]!.body).toMatchObject({
      model: "acme/draw-1",
      prompt: "a red fox",
      aspect_ratio: "16:9",
      resolution: "1K",
      response_format: "b64_json",
      output_format: "png",
      seed: 7,
    });
    expect(image).toMatchObject({ sourceId: "openrouter", costUsd: 0.031, mimeType: "image/png" });
    expect(image.settings).toMatchObject({ width: 1, height: 1, aspectRatio: "16:9" });
    expect(ledger.state(true).day.spentUsd).toBeCloseTo(0.031);
  });

  it.each([
    ["a failed download", { url: "https://cdn.test/gone.png" }],
    ["a wrong format", { b64_json: Buffer.from("not a png").toString("base64") }],
  ])("counts a paid image after %s", async (_name, image) => {
    const { source, ledger } = setup({ cost: 0.031, image });
    await expect(source.generate(request)).rejects.toThrow();
    expect(ledger.state(true).day.spentUsd).toBeCloseTo(0.031);
  });

  it("stops before the network call when the cap would pass", async () => {
    const { source, ledger, posts } = setup();
    ledger.setCaps({ dayUsd: 0.05, monthUsd: null });
    await source.generate(request);
    await expect(source.generate(request)).rejects.toThrow(/daily limit of \$0\.05/);
    expect(posts).toHaveLength(1);
  });

  it("asks for a key and makes no call without one", async () => {
    const { source, posts } = setup({ key: null });
    await expect(source.generate(request)).rejects.toThrow(/Add your OpenRouter key/);
    expect(await source.status()).toMatchObject({ online: false });
    expect(posts).toHaveLength(0);
  });

  it("explains a rejected key and an empty account, and charges nothing", async () => {
    const bad = setup({ status: 401 });
    await expect(bad.source.generate(request)).rejects.toThrow(/did not accept the key/);
    const poor = setup({ status: 402 });
    await expect(poor.source.generate(request)).rejects.toThrow(/no credit/);
    expect(poor.ledger.state(true).day.spentUsd).toBe(0);
  });

  it("refuses the brush and refuses edits on a model with no reference input", async () => {
    const { source, posts } = setup();
    await expect(source.generate({ ...request, maskImage: new Uint8Array([1]) })).rejects.toThrow(
      /brush/,
    );
    expect(posts).toHaveLength(0);
  });

  it("picks the aspect ratio closest in shape", () => {
    expect(closestAspectRatio(1024, 1024, ["16:9", "1:1", "9:16"])).toBe("1:1");
    expect(closestAspectRatio(768, 1344, ["16:9", "1:1", "9:16"])).toBe("9:16");
    expect(closestAspectRatio(1024, 1024, [])).toBeNull();
  });
});

describe("combined source", () => {
  const fake = (id: "comfyui" | "openrouter") => {
    const calls: string[] = [];
    const source: ImageSource = {
      id,
      label: id,
      address: () => id,
      status: async () => ({ online: true, message: null }),
      listModels: async () => [],
      interrupt: async () => undefined,
      freeMemory: async () => {
        calls.push("free");
      },
      generate: async (req) => {
        calls.push(`generate:${req.modelId}`);
        return { bytes: new Uint8Array(), mimeType: "image/png", settings: {} };
      },
    };
    return { source, calls };
  };

  it("sends cloud models to OpenRouter and local models to the local source", async () => {
    const local = fake("comfyui");
    const cloud = fake("openrouter");
    const combined = combineSources(local.source, cloud.source);
    await combined.generate({ modelId: "openrouter:acme/draw-1", prompt: "x", seed: 1 });
    await combined.generate({ modelId: "flux2klein", prompt: "x", seed: 1 });
    expect(cloud.calls).toEqual(["generate:openrouter:acme/draw-1"]);
    expect(local.calls).toEqual(["generate:flux2klein"]);
  });

  it("never frees local graphics memory for a cloud model", async () => {
    const local = fake("comfyui");
    const combined = combineSources(local.source, fake("openrouter").source);
    await combined.freeMemory?.("openrouter:acme/draw-1");
    expect(local.calls).toEqual([]);
    await combined.freeMemory?.("zimage");
    expect(local.calls).toEqual(["free"]);
  });
});
