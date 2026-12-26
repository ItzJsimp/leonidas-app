// @effect-diagnostics nodeBuiltinImport:off -- macOS platform boundary: asks CoreGraphics for the window list through osascript.
import * as NodeChildProcess from "node:child_process";

import type { SnipDisplay, SnipWindow } from "./SnipGeometry.ts";

const LOOKUP_TIMEOUT_MS = 3_000;

/** Normal (layer 0) windows, front first. Bounds are in points, like Electron's DIPs. */
const SCRIPT = `
ObjC.import("CoreGraphics");
function run() {
  const list = $.CGWindowListCopyWindowInfo(
    $.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements,
    $.kCGNullWindowID,
  );
  $.CFMakeCollectable(list);
  const windows = [];
  for (let i = 0; i < $.CFArrayGetCount(list); i++) {
    const w = ObjC.castRefToObject($.CFArrayGetValueAtIndex(list, i));
    if (w.objectForKey("kCGWindowLayer").js !== 0) continue;
    if (w.objectForKey("kCGWindowAlpha").js === 0) continue;
    const b = ObjC.deepUnwrap(w.objectForKey("kCGWindowBounds"));
    windows.push({
      id: w.objectForKey("kCGWindowNumber").js,
      // The window name needs screen recording access. The app name is the fallback.
      title: String(ObjC.unwrap(w.objectForKey("kCGWindowName")) || ObjC.unwrap(w.objectForKey("kCGWindowOwnerName")) || ""),
      bounds: { x: b.X, y: b.Y, width: b.Width, height: b.Height },
    });
  }
  return JSON.stringify(windows);
}`;

export type MacWindowLookup = () => Promise<string>;

const runLookup: MacWindowLookup = () =>
  new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", SCRIPT],
      { timeout: LOOKUP_TIMEOUT_MS, maxBuffer: 1024 * 1024 },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });

function isWindow(value: unknown): value is SnipWindow {
  const window = value as Partial<SnipWindow> | null;
  const bounds = window?.bounds;
  return (
    typeof window?.id === "number" &&
    typeof window.title === "string" &&
    [bounds?.x, bounds?.y, bounds?.width, bounds?.height].every((n) => Number.isFinite(n))
  );
}

/**
 * The windows in the overlay's pixel space, scaled by the display that holds each center.
 * A failed lookup is an empty list: area and screen snips still work.
 */
export async function listMacWindows(
  displays: ReadonlyArray<SnipDisplay>,
  lookup: MacWindowLookup = runLookup,
): Promise<ReadonlyArray<SnipWindow>> {
  let listed: unknown;
  try {
    listed = JSON.parse(await lookup());
  } catch {
    return [];
  }
  if (!Array.isArray(listed)) return [];
  return listed.filter(isWindow).flatMap((window) => {
    const { x, y, width, height } = window.bounds;
    const display = displays.find(({ dipBounds: dip }) => {
      const cx = x + width / 2;
      const cy = y + height / 2;
      return cx >= dip.x && cy >= dip.y && cx < dip.x + dip.width && cy < dip.y + dip.height;
    });
    if (!display) return [];
    const { dipBounds: dip, physicalBounds: physical, scaleFactor: scale } = display;
    return [
      {
        id: window.id,
        title: window.title,
        bounds: {
          x: Math.round(physical.x + (x - dip.x) * scale),
          y: Math.round(physical.y + (y - dip.y) * scale),
          width: Math.round(width * scale),
          height: Math.round(height * scale),
        },
      },
    ];
  });
}
