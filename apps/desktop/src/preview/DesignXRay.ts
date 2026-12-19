// @effect-diagnostics globalDate:off globalTimers:off - This isolated Electron preload does not run inside an Effect runtime.
import type {
  PreviewAnnotationRect,
  PreviewDesignXRayFinding,
  PreviewDesignXRayKind,
  PreviewDesignXRayReport,
} from "@t3tools/contracts";

/**
 * Design X-Ray: a read-only scan of the live page for three kinds of drift
 * from the design system (low contrast, hardcoded colors, off-grid gaps) and
 * an isolated Shadow DOM overlay that outlines each finding.
 */

const ANNOTATION_ATTRIBUTE = "data-t3code-annotation-ui";
const XRAY_ATTRIBUTE = "data-t3code-xray-ui";
const XRAY_Z_INDEX = 2147483645;
const MAX_SCANNED_ELEMENTS = 200;
const MAX_FINDINGS = 30;
const GRID_UNIT_PX = 4;
const NORMAL_TEXT_MIN_CONTRAST = 4.5;
const LARGE_TEXT_MIN_CONTRAST = 3;
const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "META", "LINK"]);
const COLOR_PROPERTIES = new Set(["color", "background", "background-color", "border-color"]);
const LITERAL_COLOR_PATTERN = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i;

interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

const parseColor = (value: string): Rgba | null => {
  const text = value.trim().toLowerCase();
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const legacy = /^rgba?\(([^)]+)\)$/.exec(text);
  const modern = /^color\(srgb\s+([^)]+)\)$/.exec(text);
  const body = legacy?.[1] ?? modern?.[1];
  if (body === undefined) return null;
  const [channels = "", slashAlpha] = body.split("/");
  const parts = channels.split(/[\s,]+/).filter(Boolean);
  const alphaText = slashAlpha ?? (parts.length === 4 ? parts.pop() : undefined);
  if (parts.length !== 3) return null;
  const scale = modern ? 255 : 1;
  const [r, g, b] = parts.map((part) => Number.parseFloat(part) * scale);
  if (r === undefined || g === undefined || b === undefined) return null;
  const alpha = alphaText === undefined ? 1 : parseAlpha(alphaText.trim());
  if (![r, g, b, alpha].every(Number.isFinite)) return null;
  return { r, g, b, a: Math.min(1, Math.max(0, alpha)) };
};

const parseAlpha = (text: string): number =>
  text.endsWith("%") ? Number.parseFloat(text) / 100 : Number.parseFloat(text);

const over = (top: Rgba, bottom: Rgba): Rgba => {
  const a = top.a + bottom.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t: number, b: number) => (t * top.a + b * bottom.a * (1 - top.a)) / a;
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a };
};

const luminance = (color: Rgba): number => {
  const channel = (value: number): number => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
};

const contrastRatio = (foreground: Rgba, background: Rgba): number => {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

const effectiveBackground = (element: Element, win: Window): Rgba => {
  const layers: Rgba[] = [];
  for (let node: Element | null = element; node !== null; node = node.parentElement) {
    const parsed = parseColor(win.getComputedStyle(node).backgroundColor);
    if (parsed === null || parsed.a === 0) continue;
    layers.push(parsed);
    if (parsed.a >= 1) break;
  }
  return layers.reduceRight((below, layer) => over(layer, below), WHITE);
};

const isOverlayNode = (element: Element): boolean =>
  element.closest(`[${ANNOTATION_ATTRIBUTE}],[${XRAY_ATTRIBUTE}]`) !== null;

const hasOwnText = (element: Element): boolean =>
  Array.from(element.childNodes).some(
    (node) => node.nodeType === 3 && (node.textContent ?? "").trim().length > 0,
  );

const describeElement = (element: Element): string => {
  const parts: string[] = [];
  for (
    let node: Element | null = element;
    node !== null && parts.length < 3 && node.tagName !== "BODY" && node.tagName !== "HTML";
    node = node.parentElement
  ) {
    const tag = node.tagName.toLowerCase();
    if (node.id) {
      parts.unshift(`${tag}#${node.id}`);
      break;
    }
    const classes = (typeof node.className === "string" ? node.className : "")
      .trim()
      .split(/\s+/)
      .filter((name) => /^[\w-]+$/.test(name))
      .slice(0, 2)
      .map((name) => `.${name}`)
      .join("");
    parts.unshift(`${tag}${classes}`);
  }
  return parts.join(" > ") || element.tagName.toLowerCase();
};

const readRect = (element: Element): PreviewAnnotationRect => {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
};

const isVisible = (element: Element, win: Window): boolean => {
  const rect = element.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  const style = win.getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
};

const pxValue = (value: string): number | null => {
  const parsed = Number.parseFloat(value);
  return value.endsWith("px") && Number.isFinite(parsed) ? parsed : null;
};

const nearestGridStep = (px: number): number =>
  Math.max(GRID_UNIT_PX, Math.round(px / GRID_UNIT_PX) * GRID_UNIT_PX);

const literalColorInStyle = (element: Element): string | null => {
  const raw = element.getAttribute("style");
  if (!raw) return null;
  for (const declaration of raw.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (!COLOR_PROPERTIES.has(property) || value.includes("var(")) continue;
    const match = LITERAL_COLOR_PATTERN.exec(value);
    if (match) return value.length <= 32 ? value : match[0];
  }
  return null;
};

interface ScanResult {
  readonly report: PreviewDesignXRayReport;
  readonly elements: ReadonlyMap<string, Element>;
}

const collect = (doc: Document, win: Window): ScanResult => {
  const findings: PreviewDesignXRayFinding[] = [];
  const elements = new Map<string, Element>();
  const add = (
    element: Element,
    kind: PreviewDesignXRayKind,
    fields: Pick<PreviewDesignXRayFinding, "label" | "detail" | "measured" | "expected">,
  ): void => {
    if (findings.length >= MAX_FINDINGS) return;
    const id = `xray-${findings.length + 1}-${kind}`;
    findings.push({
      id,
      kind,
      selector: describeElement(element),
      rect: readRect(element),
      ...fields,
    });
    elements.set(id, element);
  };

  let visibleCount = 0;
  const body = doc.body;
  const candidates = body ? Array.from(body.querySelectorAll("*")) : [];
  for (const element of candidates) {
    if (visibleCount >= MAX_SCANNED_ELEMENTS || findings.length >= MAX_FINDINGS) break;
    if (SKIPPED_TAGS.has(element.tagName) || isOverlayNode(element)) continue;
    if (!isVisible(element, win)) continue;
    visibleCount += 1;
    const style = win.getComputedStyle(element);

    if (hasOwnText(element)) {
      const foreground = parseColor(style.color);
      if (foreground) {
        const background = effectiveBackground(element, win);
        const ratio = contrastRatio(over(foreground, background), background);
        const fontSize = Number.parseFloat(style.fontSize);
        const weight = style.fontWeight === "bold" ? 700 : Number.parseInt(style.fontWeight, 10);
        const large = fontSize >= 24 || (fontSize >= 18.67 && weight >= 700);
        const needed = large ? LARGE_TEXT_MIN_CONTRAST : NORMAL_TEXT_MIN_CONTRAST;
        if (ratio < needed) {
          const measured = `${ratio.toFixed(1)}:1`;
          const expected = `${needed.toFixed(1)}:1`;
          add(element, "contrast", {
            label: `${measured} contrast`,
            detail: `Text is ${measured} against its background, needs ${expected}`,
            measured,
            expected,
          });
        }
      }
    }

    const literal = literalColorInStyle(element);
    if (literal) {
      add(element, "hex", {
        label: literal,
        detail: `Color ${literal} is typed in the element, use a design token`,
        measured: literal,
        expected: "a design token",
      });
    }

    if (/^(inline-)?(flex|grid)$/.test(style.display)) {
      const gaps = [pxValue(style.columnGap), pxValue(style.rowGap)];
      const offGrid = gaps.find((gap) => gap !== null && gap > 0 && Math.round(gap) % 4 !== 0);
      if (offGrid !== undefined && offGrid !== null) {
        const measured = `${Number(offGrid.toFixed(2))}px`;
        const expected = `${nearestGridStep(offGrid)}px`;
        add(element, "grid", {
          label: `gap ${measured} · grid ${expected}`,
          detail: `Gap is ${measured}, the 4px grid says ${expected}`,
          measured,
          expected,
        });
      }
    }
  }

  return {
    report: {
      url: win.location.href,
      viewportWidth: win.innerWidth,
      viewportHeight: win.innerHeight,
      findings,
      scannedAt: new Date().toISOString(),
    },
    elements,
  };
};

export const scanDocumentForDesignDrift = (doc: Document, win: Window): PreviewDesignXRayReport =>
  collect(doc, win).report;

const ERROR_COLOR = "var(--t3-error, #ef4444)";
const WARNING_COLOR = "var(--t3-warning, #f59e0b)";
const PILL_ERROR = `color-mix(in srgb, ${ERROR_COLOR} 68%, black)`;
const PILL_WARNING = `color-mix(in srgb, ${WARNING_COLOR} 55%, black)`;

export interface DesignXRayController {
  /** Scan, paint the overlay and return the report. Safe to call again to rescan. */
  readonly enable: () => PreviewDesignXRayReport;
  /** Remove the overlay and every listener. Safe to call when already off. */
  readonly disable: () => void;
}

export const createDesignXRayController = (doc: Document, win: Window): DesignXRayController => {
  let host: HTMLDivElement | null = null;
  let layer: HTMLDivElement | null = null;
  let current: ScanResult | null = null;
  let frame: number | null = null;

  const paint = (): void => {
    if (!layer || !current) return;
    layer.replaceChildren();
    for (const finding of current.report.findings) {
      const element = current.elements.get(finding.id);
      if (!element?.isConnected) continue;
      const rect = readRect(element);
      if (rect.width < 1 || rect.height < 1) continue;
      const color = finding.kind === "contrast" ? ERROR_COLOR : WARNING_COLOR;
      const pillColor = finding.kind === "contrast" ? PILL_ERROR : PILL_WARNING;
      const outline = doc.createElement("div");
      outline.style.cssText = `position:fixed;left:${rect.x - 3}px;top:${rect.y - 3}px;width:${rect.width + 6}px;height:${rect.height + 6}px;border:1.5px solid ${color};border-radius:3px;box-sizing:border-box;pointer-events:none`;
      const pill = doc.createElement("div");
      pill.textContent = finding.label;
      pill.style.cssText = `position:fixed;left:${Math.max(0, rect.x - 3)}px;top:${Math.max(0, rect.y + rect.height + 5)}px;display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:5px;background:${pillColor};color:#fff;font:500 11px ui-monospace,Consolas,monospace;white-space:nowrap;max-width:260px;overflow:hidden;text-overflow:ellipsis;pointer-events:none`;
      layer.append(outline, pill);
    }
  };

  const schedulePaint = (): void => {
    if (frame !== null) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      paint();
    });
  };

  const disable = (): void => {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    win.removeEventListener("scroll", schedulePaint, true);
    win.removeEventListener("resize", schedulePaint);
    host?.remove();
    host = null;
    layer = null;
    current = null;
  };

  const enable = (): PreviewDesignXRayReport => {
    if (!host) {
      host = doc.createElement("div");
      host.setAttribute(XRAY_ATTRIBUTE, "");
      host.style.cssText = `position:fixed;inset:0;z-index:${XRAY_Z_INDEX};pointer-events:none`;
      const shadow = host.attachShadow({ mode: "closed" });
      layer = doc.createElement("div");
      layer.style.cssText = "position:fixed;inset:0;pointer-events:none";
      shadow.appendChild(layer);
      doc.documentElement.appendChild(host);
      win.addEventListener("scroll", schedulePaint, { capture: true, passive: true });
      win.addEventListener("resize", schedulePaint, { passive: true });
    }
    current = collect(doc, win);
    paint();
    return current.report;
  };

  return { enable, disable };
};
