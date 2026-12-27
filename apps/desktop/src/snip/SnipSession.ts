// Pointer state machine for one snip. All points and rectangles are physical pixels.
import {
  hitTestWindow,
  interpretGesture,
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
  /** Screen or window that a click takes now. */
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

export type SnipCommand = SnipTool | "screen" | "undo" | "toggle-window";

export interface SnipSession {
  readonly move: (point: SnipPoint) => SnipView;
  readonly down: (point: SnipPoint) => void;
  /** Returns an outcome when the click or drag finishes the snip. */
  readonly up: (point: SnipPoint) => SnipOutcome | undefined;
  /** A toolbar button or key. "screen" takes the display under the point at once. */
  readonly command: (command: SnipCommand, point: SnipPoint) => SnipOutcome | undefined;
  readonly cancel: () => SnipOutcome;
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

  const displayRect = (point: SnipPoint): SnipRect | undefined =>
    displays.find(({ physicalBounds: rect }) => {
      return (
        point.x >= rect.x &&
        point.y >= rect.y &&
        point.x < rect.x + rect.width &&
        point.y < rect.y + rect.height
      );
    })?.physicalBounds;

  const dragSelection = (point: SnipPoint): SnipRect | undefined => {
    if (!pressedAt || !bounds) return undefined;
    const gesture = interpretGesture(pressedAt, point);
    return gesture.kind === "drag" ? clampRect(gesture.rect, bounds) : undefined;
  };

  /** What a click takes in the current tool. */
  const target = (point: SnipPoint) => {
    if (tool === "window") {
      const hit = hitTestWindow(windows, displays, point);
      return hit ? { highlight: hit.bounds, label: hit.title } : undefined;
    }
    const rect = tool === "area" ? displayRect(point) : undefined;
    return rect ? { highlight: rect } : undefined;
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
      else if (command === "toggle-window") tool = tool === "window" ? "area" : "window";
      else tool = command;
      return undefined;
    },
    cancel: () => {
      finished = true;
      pressedAt = undefined;
      return { kind: "cancelled" };
    },
  };
}
