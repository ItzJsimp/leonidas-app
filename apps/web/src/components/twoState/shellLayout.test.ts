import { describe, expect, it } from "vite-plus/test";

import {
  clampRailWidth,
  clampRatio,
  keyRailWidth,
  keyRatio,
  paneLayout,
  RAIL_DEFAULT_WIDTH,
  RAIL_MAX_WIDTH,
  RAIL_MIN_WIDTH,
  stepRatio,
} from "./shellLayout";

describe("paneLayout", () => {
  it("splits at 1280 px and wider when the split is on", () => {
    expect(paneLayout({ width: 1280, split: true, routeKind: "window" }).mode).toBe("split");
    expect(paneLayout({ width: 1920, split: true, routeKind: "thread" }).mode).toBe("split");
  });

  it("shows one pane below 1280 px", () => {
    expect(paneLayout({ width: 1279, split: true, routeKind: "window" })).toEqual({
      mode: "single",
      show: "left",
    });
    expect(paneLayout({ width: 900, split: true, routeKind: "thread" })).toEqual({
      mode: "single",
      show: "chat",
    });
  });

  it("shows one pane when the person turned the split off", () => {
    expect(paneLayout({ width: 1920, split: false, routeKind: "thread" })).toEqual({
      mode: "single",
      show: "chat",
    });
  });
});

describe("clampRatio", () => {
  it("keeps 360 px for each pane", () => {
    expect(clampRatio(0.1, 1200)).toBeCloseTo(0.3);
    expect(clampRatio(0.95, 1200)).toBeCloseTo(0.7);
    expect(clampRatio(0.5, 1200)).toBe(0.5);
  });

  it("falls back to half when the width cannot hold two panes", () => {
    expect(clampRatio(0.1, 600)).toBe(0.5);
    expect(clampRatio(0.9, 0)).toBe(0.5);
  });

  it("ignores a ratio that is not a number", () => {
    expect(clampRatio(Number.NaN, 1200)).toBe(0.5);
  });
});

describe("stepRatio", () => {
  it("moves 2 percent and stays inside the limits", () => {
    expect(stepRatio(0.5, 1, 1200)).toBeCloseTo(0.52);
    expect(stepRatio(0.5, -1, 1200)).toBeCloseTo(0.48);
    expect(stepRatio(0.7, 1, 1200)).toBeCloseTo(0.7);
  });
});

describe("keyRatio", () => {
  it("steps with the arrow keys and jumps to the limits with Home and End", () => {
    expect(keyRatio("ArrowRight", 0.5, 1200)).toBeCloseTo(0.52);
    expect(keyRatio("ArrowLeft", 0.5, 1200)).toBeCloseTo(0.48);
    expect(keyRatio("Home", 0.5, 1200)).toBeCloseTo(0.3);
    expect(keyRatio("End", 0.5, 1200)).toBeCloseTo(0.7);
  });
  it("ignores other keys", () => {
    expect(keyRatio("a", 0.5, 1200)).toBeNull();
  });
});

describe("sidebar width", () => {
  it("holds a dragged width between the limits and rounds it", () => {
    expect(clampRailWidth(100)).toBe(RAIL_MIN_WIDTH);
    expect(clampRailWidth(900)).toBe(RAIL_MAX_WIDTH);
    expect(clampRailWidth(212.4)).toBe(212);
    expect(clampRailWidth(Number.NaN)).toBe(RAIL_DEFAULT_WIDTH);
  });

  it("steps 8 px with the arrow keys and jumps to a limit with Home and End", () => {
    expect(keyRailWidth("ArrowRight", 200)).toBe(208);
    expect(keyRailWidth("ArrowLeft", 200)).toBe(192);
    expect(keyRailWidth("ArrowLeft", RAIL_MIN_WIDTH)).toBe(RAIL_MIN_WIDTH);
    expect(keyRailWidth("Home", 250)).toBe(RAIL_MIN_WIDTH);
    expect(keyRailWidth("End", 250)).toBe(RAIL_MAX_WIDTH);
    expect(keyRailWidth("a", 250)).toBeNull();
  });
});
