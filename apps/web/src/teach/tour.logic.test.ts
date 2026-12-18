import { describe, expect, it } from "vite-plus/test";

import { railItems } from "~/components/twoState/railItems";

import { guideFor } from "./guides";
import { tourIsDue, tourStopsFor } from "./tour.logic";

describe("tourStopsFor", () => {
  it("makes one stop per rail tab and puts Automations last", () => {
    const main = railItems({ business: true, builder: true, scribe: true }).main;
    const stops = tourStopsFor(main);
    expect(stops).toHaveLength(main.length);
    expect(stops.at(-1)?.item.id).toBe("automations");
    for (const stop of stops) expect(stop.guide).toBe(guideFor(stop.item.id));
  });

  it("follows a tab that goes away", () => {
    const plain = tourStopsFor(railItems({ business: false, builder: false, scribe: false }).main);
    expect(plain.map((stop) => stop.item.id)).not.toContain("scribe");
  });
});

describe("tourIsDue", () => {
  const base = {
    status: "armed",
    setupStartedAt: "2026-12-17",
    tourSeen: false,
    pathname: "/command-center",
  } as const;
  it("is due only for an armed profile with saved setup and an unseen tour", () => {
    expect(tourIsDue(base)).toBe(true);
    expect(tourIsDue({ ...base, status: "idle" })).toBe(false);
    expect(tourIsDue({ ...base, status: "done" })).toBe(false);
    expect(tourIsDue({ ...base, setupStartedAt: null })).toBe(false);
    expect(tourIsDue({ ...base, tourSeen: true })).toBe(false);
    expect(tourIsDue({ ...base, pathname: "/welcome" })).toBe(false);
  });
});
