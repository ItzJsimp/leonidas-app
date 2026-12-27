// Pointer state machine for one snip. All points and rectangles are physical pixels.
import {
  contains,
  hitTestWindow,
  interpretGesture,
  smallestElement,
  type SnipDisplay,
  type SnipPoint,
  type SnipRect,
  type SnipWindow,
} from "./SnipGeometry.ts";

export type SnipDrawTool = "arrow" | "box" | "blur";
export type SnipTool = "area" | "window" | SnipDrawTool;
/** A mark drawn on the frozen screen. It runs from the press to the release. */
export type SnipShape = {
  readonly kind: SnipDrawTool;
  readonly from: SnipPoint;
  readonly to: SnipPoint;
};

export type SnipView = {
  readonly tool: SnipTool;
  /** Control, window or screen that a click takes now. */
  readonly highlight?: SnipRect;
  readonly label?: string;
  /** Region being dragged. */
  readonly selection?: SnipRect;
  readonly shapes: ReadonlyArray<SnipShape>;
};

export type SnipOutcome =
  | {
      readonly kind: "selected";
      readonly rect: SnipRect;
      readonly shapes?: ReadonlyArray<SnipShape>;
    }
  | { readonly kind: "cancelled" };

export type SnipCommand = SnipTool | "screen" | "undo";

export interface SnipSession {
  readonly move: (point: SnipPoint) => SnipView;
  readonly down: (point: SnipPoint) => void;
  /** Returns an outcome when the click or drag finishes the snip. */
  readonly up: (point: SnipPoint) => SnipOutcome | undefined;
  /** A toolbar button or key. "screen" takes the display under the point at once. */
  readonly command: (command: SnipCommand, point: SnipPoint) => SnipOutcome | undefined;
  readonly cancel: () => SnipOutcome;
  /** The window that needs its controls looked up, or undefined when a control cannot be taken. */
  readonly lookupWindow: (point: SnipPoint) => SnipWindow | undefined;
  /** Adds controls found after the overlay opened. */
  readonly addElements: (windowId: number, rects: ReadonlyArray<SnipRect>) => void;
}

function unionBounds(displays: ReadonlyArray<SnipDisplay>): SnipRect {
  const left = Math.min(...displays.map((display) => display.physicalBounds.x));
  const top = Math.min(...displays.map((display) => display.physicalBounds.y));
  const right = Math.max(
    ...displays.map((display) => display.physicalBounds.x + display.physicalBounds.width),
  );
  const bottom = Math.max(
    ...displays.map((display) => display.physicalBounds.y + display.physicalBounds.height),
  );
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function clampRect(rect: SnipRect, bounds: SnipRect): SnipRect | undefined {
  const left = Math.max(rect.x, bounds.x);
  const top = Math.max(rect.y, bounds.y);
  const right = Math.min(rect.x + rect.width, bounds.x + bounds.width);
  const bottom = Math.min(rect.y + rect.height, bounds.y + bounds.height);
  return right > left && bottom > top
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : undefined;
}

const rectKey = ({ x, y, width, height }: SnipRect) => [x, y, width, height].join();

export function createSnipSession(input: {
  readonly displays: ReadonlyArray<SnipDisplay>;
  readonly windows: ReadonlyArray<SnipWindow>;
}): SnipSession {
  const { displays, windows } = input;
  const bounds = displays.length > 0 ? unionBounds(displays) : undefined;
  let tool: SnipTool = "area";
  let shapes: ReadonlyArray<SnipShape> = [];
  let pressedAt: SnipPoint | undefined;
  let finished = false;
  /** Keyed by the edges, because each lookup reports the same outer panels again. */
  const elements = new Map(
    windows.map((window) => [
      window.id,
      new Map((window.children ?? []).map((rect) => [rectKey(rect), rect])),
    ]),
  );

  const displayRect = (point: SnipPoint): SnipRect | undefined =>
    displays.find((display) => contains(display.physicalBounds, point))?.physicalBounds;

  const dragSelection = (point: SnipPoint): SnipRect | undefined => {
    if (!pressedAt || !bounds) return undefined;
    const gesture = interpretGesture(pressedAt, point);
    return gesture.kind === "drag" ? clampRect(gesture.rect, bounds) : undefined;
  };

  /** What a click takes now: the smallest control, else the window, else the whole screen. */
  const target = (point: SnipPoint) => {
    const hit = hitTestWindow(windows, displays, point);
    if (!hit) {
      const rect = displayRect(point);
      return rect ? { highlight: rect } : undefined;
    }
    const scale = displays.find((display) => contains(display.physicalBounds, point))?.scaleFactor;
    const element =
      tool === "area"
        ? smallestElement(elements.get(hit.id)?.values() ?? [], hit.bounds, point, scale ?? 1)
        : undefined;
    return element ? { highlight: element } : { highlight: hit.bounds, label: hit.title };
  };

  const draft = (point: SnipPoint): SnipShape | undefined => {
    if (!pressedAt || tool === "area" || tool === "window") return undefined;
    return interpretGesture(pressedAt, point).kind === "drag"
      ? { kind: tool, from: pressedAt, to: point }
      : undefined;
  };

  const view = (point: SnipPoint): SnipView => {
    if (finished) return { tool, shapes };
    const shape = draft(point);
    if (shape) return { tool, shapes: [...shapes, shape] };
    if (tool !== "area" && tool !== "window") return { tool, shapes };
    const selection = dragSelection(point);
    if (selection) return { tool, shapes, selection };
    return { tool, shapes, ...(pressedAt ? {} : target(point)) };
  };

  const select = (rect: SnipRect): SnipOutcome => {
    finished = true;
    return shapes.length > 0 ? { kind: "selected", rect, shapes } : { kind: "selected", rect };
  };

  return {
    move: view,
    down: (point) => {
      if (!finished) pressedAt = point;
    },
    up: (point) => {
      if (finished || !pressedAt) return undefined;
      const shape = draft(point);
      const dragged = interpretGesture(pressedAt, point).kind === "drag";
      const selection = dragSelection(point);
      pressedAt = undefined;
      if (tool !== "area" && tool !== "window") {
        if (shape) shapes = [...shapes, shape];
        return undefined;
      }
      if (dragged) return selection ? select(selection) : undefined;
      const hit = target(point);
      return hit ? select(hit.highlight) : undefined;
    },
    command: (command, point) => {
      if (finished) return undefined;
      pressedAt = undefined;
      if (command === "screen") {
        const rect = displayRect(point);
        return rect ? select(rect) : undefined;
      }
      if (command === "undo") shapes = shapes.slice(0, -1);
      else tool = command;
      return undefined;
    },
    cancel: () => {
      finished = true;
      pressedAt = undefined;
      return { kind: "cancelled" };
    },
    lookupWindow: (point) =>
      finished || pressedAt || tool !== "area"
        ? undefined
        : hitTestWindow(windows, displays, point),
    addElements: (windowId, rects) => {
      const known = elements.get(windowId);
      for (const rect of rects) known?.set(rectKey(rect), rect);
    },
  };
}
