import { describe, expect, it } from "vite-plus/test";

import { railItems } from "~/components/twoState/railItems";

import { guideFor } from "./guides";
import { tourIsDue, tourShouldArm, tourStopsFor } from "./tour.logic";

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
  const base = { status: "armed", ready: true, pathname: "/command-center" } as const;
  it("is due only for an armed profile once the record is loaded", () => {
    expect(tourIsDue(base)).toBe(true);
    expect(tourIsDue({ ...base, ready: false })).toBe(false);
    expect(tourIsDue({ ...base, status: "idle" })).toBe(false);
    expect(tourIsDue({ ...base, status: "done" })).toBe(false);
    expect(tourIsDue({ ...base, pathname: "/welcome" })).toBe(false);
  });
});

describe("tourShouldArm", () => {
  const base = {
    status: "idle",
    ready: true,
    tourRecorded: false,
    onboardingCompletedAt: "2026-01-01T00:00:00Z",
  } as const;
  it("arms a profile that finished setup earlier and has no tour mark", () => {
    expect(tourShouldArm(base)).toBe(true);
    expect(tourShouldArm({ ...base, ready: false })).toBe(false);
    expect(tourShouldArm({ ...base, tourRecorded: true })).toBe(false);
    expect(tourShouldArm({ ...base, status: "done" })).toBe(false);
    expect(tourShouldArm({ ...base, onboardingCompletedAt: null })).toBe(false);
  });
});
