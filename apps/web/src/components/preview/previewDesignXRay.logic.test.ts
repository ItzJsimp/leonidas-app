import { FILL_PREVIEW_VIEWPORT, type PreviewDesignXRayReport } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  appendFixPrompt,
  buildFixAllDriftPrompt,
  driftCountLabel,
  fixAllDriftLabel,
  isMirrorWidthActive,
  mirrorThumbWidth,
  nextMirrorViewport,
  XRAY_MIRROR_WIDTHS,
} from "./previewDesignXRay.logic";

const [desktop, tablet, phone] = XRAY_MIRROR_WIDTHS as [
  (typeof XRAY_MIRROR_WIDTHS)[number],
  (typeof XRAY_MIRROR_WIDTHS)[number],
  (typeof XRAY_MIRROR_WIDTHS)[number],
];

const report: PreviewDesignXRayReport = {
  url: "http://localhost:3000/",
  viewportWidth: 1440,
  viewportHeight: 900,
  scannedAt: "2026-12-18T00:00:00.000Z",
  findings: [
    {
      id: "xray-1-contrast",
      kind: "contrast",
      selector: "span.branch",
      label: "3.1:1 contrast",
      detail: "Text is 3.1:1 against its background, needs 4.5:1",
      measured: "3.1:1",
      expected: "4.5:1",
      rect: { x: 0, y: 0, width: 10, height: 10 },
    },
    {
      id: "xray-2-grid",
      kind: "grid",
      selector: "div.actions",
      label: "gap 6px · grid 8px",
      detail: "Gap is 6px, the 4px grid says 8px",
      measured: "6px",
      expected: "8px",
      rect: { x: 0, y: 0, width: 10, height: 10 },
    },
  ],
};

describe("previewDesignXRay.logic", () => {
  it("offers 1440, 768 and 390 with the sizes the design asks for", () => {
    expect(XRAY_MIRROR_WIDTHS).toEqual([
      { width: 1440, height: 900 },
      { width: 768, height: 900 },
      { width: 390, height: 844 },
    ]);
  });

  it("draws cards in proportion to the page width", () => {
    expect(mirrorThumbWidth(1440)).toBe(216);
    expect(mirrorThumbWidth(768)).toBe(115);
    expect(mirrorThumbWidth(390)).toBe(58);
  });

  it("switches to the clicked width and goes back to fill on the active card", () => {
    expect(nextMirrorViewport(FILL_PREVIEW_VIEWPORT, phone)).toEqual({
      _tag: "freeform",
      width: 390,
      height: 844,
    });
    const atTablet = nextMirrorViewport(FILL_PREVIEW_VIEWPORT, tablet);
    expect(isMirrorWidthActive(atTablet, tablet)).toBe(true);
    expect(isMirrorWidthActive(atTablet, desktop)).toBe(false);
    expect(nextMirrorViewport(atTablet, tablet)).toEqual(FILL_PREVIEW_VIEWPORT);
    expect(isMirrorWidthActive(FILL_PREVIEW_VIEWPORT, desktop)).toBe(false);
  });

  it("labels the drift count and the Fix All button", () => {
    expect(driftCountLabel(0)).toBe("0 drifts");
    expect(driftCountLabel(1)).toBe("1 drift");
    expect(driftCountLabel(3)).toBe("3 drifts");
    expect(fixAllDriftLabel(3)).toBe("Fix All Drift (3)");
  });

  it("builds a prompt with selector, kind, measured, expected and all widths", () => {
    const prompt = buildFixAllDriftPrompt(report);
    expect(prompt).toContain("Fix 2 drifts from the design system on http://localhost:3000/.");
    expect(prompt).toContain("1440, 768, 390");
    expect(prompt).toContain("- Contrast · `span.branch` · measured 3.1:1, expected 4.5:1");
    expect(prompt).toContain("- Grid · `div.actions` · measured 6px, expected 8px");
  });

  it("appends below what the user typed and never overwrites it", () => {
    expect(appendFixPrompt("", "FIX")).toBe("FIX");
    expect(appendFixPrompt("  \n", "FIX")).toBe("FIX");
    expect(appendFixPrompt("Make it pop  \n", "FIX")).toBe("Make it pop\n\nFIX");
  });
});
