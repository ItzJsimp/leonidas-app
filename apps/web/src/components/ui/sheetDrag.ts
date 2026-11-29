// Drag rules for a bottom sheet: it follows the finger 1:1 downward, resists upward,
// and closes when the drag, plus the momentum of the release, passes 40% of its height.

/** Upward drags rubber-band: the further past the top, the less the sheet follows. */
export function sheetOffset(drag: number, height: number): number {
  if (drag >= 0) return drag;
  const constant = 0.55;
  return -((-drag * height * constant) / (height + constant * -drag));
}

/** Where the sheet would come to rest if the finger let go now (px, y positive = down). */
export function projectedRest(offset: number, velocity: number): number {
  // Apple's projection with a fast deceleration rate (0.99): rest = offset + v * 0.099.
  return offset + (velocity / 1000) * (0.99 / (1 - 0.99));
}

export function shouldDismissSheet(offset: number, velocity: number, height: number): boolean {
  return height > 0 && projectedRest(offset, velocity) > height * 0.4;
}

/** Velocity in px/s from the newest pointer samples (about the last 100 ms). */
export function releaseVelocity(samples: ReadonlyArray<{ y: number; t: number }>): number {
  const last = samples.at(-1);
  if (!last) return 0;
  const first = samples.find((sample) => last.t - sample.t <= 100) ?? last;
  const elapsed = last.t - first.t;
  return elapsed > 0 ? ((last.y - first.y) / elapsed) * 1000 : 0;
}
