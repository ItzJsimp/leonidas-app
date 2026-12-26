// Runs one snip from frozen frames to a saved PNG. Electron, the overlay and the disk are injected.
import type { DesktopSnipResult } from "@t3tools/contracts";

import { drawSnipShapes } from "./SnipAnnotate.ts";
import { composeBitmap, type SnipCapture, type SnipFrame } from "./SnipCompose.ts";
import { cropPiecesForRect, type SnipDisplay, type SnipWindow } from "./SnipGeometry.ts";
import { createSnipSession, type SnipOutcome, type SnipSession } from "./SnipSession.ts";

export interface SnipRunnerDeps {
  readonly displays: ReadonlyArray<SnipDisplay>;
  /** One frozen frame per display, at physical size. Later displays may still be on their way. */
  readonly captureFrames: (
    displays: ReadonlyArray<SnipDisplay>,
  ) => Promise<ReadonlyMap<number, SnipCapture>>;
  readonly listWindows: () => Promise<ReadonlyArray<SnipWindow>>;
  /** Shows the overlay and resolves when the user picks or cancels. */
  readonly pick: (input: {
    readonly session: SnipSession;
    readonly displays: ReadonlyArray<SnipDisplay>;
    readonly frames: ReadonlyMap<number, SnipCapture>;
  }) => Promise<SnipOutcome>;
  readonly encodePng: (frame: SnipFrame) => Promise<Buffer>;
  readonly save: (png: Buffer) => Promise<{ readonly path: string; readonly name: string }>;
  /** Puts the finished image on the clipboard. */
  readonly copy: (png: Buffer) => Promise<void>;
  /** Called once, as soon as the user is done with the overlay and before the slow encode. */
  readonly release?: () => void;
}

const UNSAVED_NAME = "snip.png";

/**
 * Electron rounds a display's physical size from its DIP size, so it can be a few pixels
 * off at fractional scales. The captured frame is the real pixel grid, so it wins.
 */
export function reconcileDisplays(
  displays: ReadonlyArray<SnipDisplay>,
  frames: ReadonlyMap<number, Pick<SnipCapture, "width" | "height">>,
): ReadonlyArray<SnipDisplay> {
  return displays.map((display) => {
    const frame = frames.get(display.id);
    if (
      !frame ||
      (frame.width === display.physicalBounds.width &&
        frame.height === display.physicalBounds.height)
    ) {
      return display;
    }
    return {
      ...display,
      physicalBounds: { ...display.physicalBounds, width: frame.width, height: frame.height },
    };
  });
}

/** Freezes the screens, then waits for the user to pick something. */
async function selectArea(deps: SnipRunnerDeps) {
  const [frames, windows] = await Promise.all([
    deps.captureFrames(deps.displays),
    deps.listWindows(),
  ]);
  // A silent cancel would look like a button that does nothing.
  if (frames.size === 0) throw new Error("No screen could be captured.");
  const displays = reconcileDisplays(deps.displays, frames);
  const session = createSnipSession({ displays, windows });
  return { displays, frames, outcome: await deps.pick({ session, displays, frames }) };
}

export async function runSnip(deps: SnipRunnerDeps): Promise<DesktopSnipResult> {
  const { displays, frames, outcome } = await selectArea(deps).finally(() => deps.release?.());
  if (outcome.kind === "cancelled") return { status: "cancelled" };

  const { rect } = outcome;
  const pieces = cropPiecesForRect(displays, rect);
  if (pieces.length === 0) return { status: "cancelled" };
  const ready = new Map<number, SnipFrame>();
  for (const { displayId } of pieces) {
    const frame = await frames.get(displayId)?.frame.catch(() => undefined);
    if (frame) ready.set(displayId, frame);
  }
  if (ready.size === 0) throw new Error("That screen could not be captured.");
  const image: SnipFrame = {
    width: rect.width,
    height: rect.height,
    bgra: composeBitmap(pieces, ready, rect),
  };
  const scale = displays.find((display) => display.id === pieces[0]!.displayId)?.scaleFactor;
  drawSnipShapes(image, outcome.shapes ?? [], rect, scale ?? 1);
  const png = await deps.encodePng(image);
  const [saved] = await Promise.all([
    deps.save(png).catch(() => ({ path: "", name: UNSAVED_NAME })),
    // A busy clipboard must not lose the snip.
    deps.copy(png).catch(() => undefined),
  ]);
  return {
    status: "saved",
    path: saved.path,
    name: saved.name,
    width: image.width,
    height: image.height,
    dataUrl: `data:image/png;base64,${png.toString("base64")}`,
  };
}
