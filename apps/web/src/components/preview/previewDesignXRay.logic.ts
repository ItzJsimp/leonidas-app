import {
  FILL_PREVIEW_VIEWPORT,
  type PreviewDesignXRayFinding,
  type PreviewDesignXRayKind,
  type PreviewDesignXRayReport,
  type PreviewViewportSetting,
} from "@t3tools/contracts";

interface XRayMirrorWidth {
  readonly width: number;
  readonly height: number;
}

/** The three widths the mirror dock offers, widest first. */
export const XRAY_MIRROR_WIDTHS: ReadonlyArray<XRayMirrorWidth> = [
  { width: 1440, height: 900 },
  { width: 768, height: 900 },
  { width: 390, height: 844 },
];

const MIRROR_THUMB_MAX_PX = 216;

/** Card width in px, proportional to the page width (1440 gets the full card). */
export function mirrorThumbWidth(width: number): number {
  return Math.round((width / XRAY_MIRROR_WIDTHS[0]!.width) * MIRROR_THUMB_MAX_PX);
}

/** True when the tab currently shows exactly this mirror width. */
export function isMirrorWidthActive(
  viewport: PreviewViewportSetting,
  mirror: XRayMirrorWidth,
): boolean {
  return viewport._tag !== "fill" && viewport.width === mirror.width;
}

/** Clicking a card switches to its width. Clicking the active card goes back to fill. */
export function nextMirrorViewport(
  viewport: PreviewViewportSetting,
  mirror: XRayMirrorWidth,
): PreviewViewportSetting {
  if (isMirrorWidthActive(viewport, mirror)) return FILL_PREVIEW_VIEWPORT;
  return { _tag: "freeform", width: mirror.width, height: mirror.height };
}

export const XRAY_KIND_LABEL: Record<PreviewDesignXRayKind, string> = {
  contrast: "Contrast",
  hex: "Hex",
  grid: "Grid",
};

/**
 * Solid chip fill with white text. Both mixes darken the theme color by 45
 * percent, which keeps white text above 4.5:1 in the light and the dark theme.
 */
export const XRAY_KIND_CHIP_CLASS: Record<PreviewDesignXRayKind, string> = {
  contrast: "bg-[color-mix(in_srgb,var(--color-error),black_45%)] text-white",
  hex: "bg-[color-mix(in_srgb,var(--color-warning),black_45%)] text-white",
  grid: "bg-[color-mix(in_srgb,var(--color-warning),black_45%)] text-white",
};

export function driftCountLabel(count: number): string {
  return count === 1 ? "1 drift" : `${count} drifts`;
}

export function fixAllDriftLabel(count: number): string {
  return `Fix All Drift (${count})`;
}

function findingLine(finding: PreviewDesignXRayFinding): string {
  return `- ${XRAY_KIND_LABEL[finding.kind]} · \`${finding.selector}\` · measured ${finding.measured}, expected ${finding.expected}`;
}

/** The structured prompt that Fix All Drift puts in the composer. */
export function buildFixAllDriftPrompt(report: PreviewDesignXRayReport): string {
  const widths = XRAY_MIRROR_WIDTHS.map((mirror) => mirror.width).join(", ");
  return [
    `Fix ${driftCountLabel(report.findings.length)} from the design system on ${report.url}.`,
    `Found at ${report.viewportWidth}px wide. Check it again at ${widths}px.`,
    "",
    ...report.findings.map(findingLine),
  ].join("\n");
}

/** Add the fix prompt below what the user already typed. Never overwrite it. */
export function appendFixPrompt(existing: string, fixPrompt: string): string {
  const trimmed = existing.trimEnd();
  return trimmed.length === 0 ? fixPrompt : `${trimmed}\n\n${fixPrompt}`;
}
