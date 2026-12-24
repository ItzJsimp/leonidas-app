import { describe, expect, it } from "vite-plus/test";
import { createSnowflakes, SNOWFLAKE_COUNT, stepSnowflakes } from "./snowField";

describe("snowField", () => {
  it("builds the same field every time, mostly soft flakes with a few crystals", () => {
    const flakes = createSnowflakes();
    expect(flakes).toEqual(createSnowflakes());
    expect(flakes).toHaveLength(SNOWFLAKE_COUNT);
    const crystals = flakes.filter((flake) => flake.crystal).length;
    expect(crystals).toBeGreaterThan(0);
    expect(crystals).toBeLessThan(SNOWFLAKE_COUNT / 4);
  });

  it("falls down", () => {
    const [before] = createSnowflakes(1);
    const after = [{ ...before!, y: 0.2 }];
    stepSnowflakes(after, 1);
    expect(after[0]!.y).toBeGreaterThan(0.2);
  });

  it("keeps every flake in the field after a long fall", () => {
    const flakes = createSnowflakes();
    stepSnowflakes(flakes, 1e6);
    for (const flake of flakes) {
      expect(flake.y).toBeGreaterThanOrEqual(0);
      expect(flake.y).toBeLessThan(1);
    }
  });
});
