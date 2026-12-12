import { describe, expect, it } from "vite-plus/test";

import { readOverlayTheme, sameOverlayTheme } from "./overlayTheme.logic";

describe("Scribe overlay theme", () => {
  it("maps theme roles to overlay colors and leaves a missing one empty", () => {
    const theme = readOverlayTheme(
      (variable) =>
        ({ "--app-theme-surface-overlay": " #1c1c1c ", "--app-theme-text": "white" })[variable] ??
        "",
      (color) => (color === "white" ? "#ffffff" : color),
    );
    expect(theme.surface).toBe("#1c1c1c");
    expect(theme.text).toBe("#ffffff");
    expect(theme.error).toBe("");
  });

  it("sends only a theme that differs from the stored one", () => {
    const theme = readOverlayTheme(
      () => "#101010",
      (color) => color,
    );
    expect(sameOverlayTheme(null, theme)).toBe(false);
    expect(sameOverlayTheme({ ...theme }, theme)).toBe(true);
    expect(sameOverlayTheme({ ...theme, text: "#000000" }, theme)).toBe(false);
  });
});
