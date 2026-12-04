import { describe, expect, it } from "vite-plus/test";

import { MAX_WEBP_BYTES, chooseWebp, parseManifest } from "./release-screenshots.ts";

const valid = {
  baseUrl: "http://localhost:5733",
  screens: [
    {
      id: "command-center",
      route: "/command",
      alt: "Command Center showing the task board",
      steps: [{ click: "text=Tasks" }, { waitFor: "text=Board" }],
    },
  ],
};

describe("parseManifest", () => {
  it("accepts a valid manifest and applies defaults", () => {
    const manifest = parseManifest(valid);
    expect(manifest.outDir).toBe("release-posts");
    expect(manifest.screens[0]?.viewport).toEqual({ width: 1280, height: 800 });
    expect(manifest.screens[0]?.steps).toEqual([
      { click: "text=Tasks" },
      { waitFor: "text=Board" },
    ]);
  });

  it("defaults route to the root path", () => {
    const manifest = parseManifest({
      baseUrl: "http://localhost:5733",
      screens: [{ id: "home", alt: "Home" }],
    });
    expect(manifest.screens[0]?.route).toBe("/");
  });

  it("rejects bad input and names the field", () => {
    const withScreen = (screen: Record<string, unknown>) => ({
      baseUrl: "http://localhost:5733",
      screens: [screen],
    });
    const cases: Array<[unknown, RegExp]> = [
      [{ baseUrl: "http://localhost:5733", screens: [] }, /non-empty array/],
      [{ baseUrl: "not a url", screens: [valid.screens[0]] }, /baseUrl must be a URL/],
      [withScreen({ id: "Bad Id", alt: "x" }), /lowercase letters/],
      [withScreen({ id: "home", alt: "   " }), /alt must be a non-empty string/],
      [withScreen({ id: "home", route: "command", alt: "x" }), /must start with \//],
      [
        withScreen({ id: "home", alt: "x", viewport: { width: 100, height: 800 } }),
        /width must be an integer/,
      ],
      [
        withScreen({ id: "home", alt: "x", steps: [{ click: "a", waitFor: "b" }] }),
        /exactly one key/,
      ],
      [withScreen({ id: "home", alt: "x", steps: [{ type: "a" }] }), /exactly one key/],
      [
        { baseUrl: "http://localhost:5733", screens: [valid.screens[0], valid.screens[0]] },
        /duplicate screen id: command-center/,
      ],
    ];
    for (const [input, message] of cases) {
      expect(() => parseManifest(input)).toThrow(message);
    }
  });
});

describe("chooseWebp", () => {
  // Unlisted qualities are oversized, so a test only passes at a quality it names.
  const sizeAt = (sizes: Record<number, number>) => async (quality: number) =>
    new Uint8Array(sizes[quality] ?? MAX_WEBP_BYTES + 1);

  it("keeps the highest quality that fits the limit", async () => {
    const result = await chooseWebp(
      sizeAt({ 0.92: MAX_WEBP_BYTES + 1, 0.85: MAX_WEBP_BYTES, 0.78: 10 }),
    );
    expect(result.quality).toBe(0.85);
    expect(result.bytes.byteLength).toBeLessThanOrEqual(MAX_WEBP_BYTES);
  });

  it("takes the first quality when it already fits", async () => {
    const result = await chooseWebp(sizeAt({ 0.92: 1000 }));
    expect(result.quality).toBe(0.92);
  });

  it("fails when even the lowest quality is over the limit", async () => {
    await expect(chooseWebp(sizeAt({ 0.3: MAX_WEBP_BYTES + 1 }))).rejects.toThrow(
      /limit is 2097152/,
    );
  });

  it("uses a 2 MB limit by default", () => {
    expect(MAX_WEBP_BYTES).toBe(2 * 1024 * 1024);
  });
});
