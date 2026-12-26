// Burns the toolbar marks into the final BGRA bitmap. Shape points are relative to the image.
import type { SnipFrame } from "./SnipCompose.ts";
import type { SnipPoint } from "./SnipGeometry.ts";
import type { SnipShape } from "./SnipSession.ts";

/** Also the colour of the on-screen preview. BGRA order. */
const INK = [0x3b, 0x3b, 0xff, 0xff] as const;
const STROKE_DIP = 3;
/** Large blocks, so blurred text cannot be read back. */
const BLUR_BLOCK_DIP = 14;

function box(from: SnipPoint, to: SnipPoint, image: SnipFrame) {
  return {
    left: Math.max(0, Math.min(from.x, to.x)),
    top: Math.max(0, Math.min(from.y, to.y)),
    right: Math.min(image.width, Math.max(from.x, to.x)),
    bottom: Math.min(image.height, Math.max(from.y, to.y)),
  };
}

function paint(image: SnipFrame, x: number, y: number) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  image.bgra.set(INK, (y * image.width + x) * 4);
}

/** Paints every pixel inside the triangle or within `radius` of the segment's line. */
function fill(
  image: SnipFrame,
  points: ReadonlyArray<SnipPoint>,
  radius: number,
  inside: (x: number, y: number) => boolean,
) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const bottom = Math.min(image.height - 1, Math.ceil(Math.max(...ys) + radius));
  const right = Math.min(image.width - 1, Math.ceil(Math.max(...xs) + radius));
  for (let y = Math.max(0, Math.floor(Math.min(...ys) - radius)); y <= bottom; y += 1) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs) - radius)); x <= right; x += 1) {
      if (inside(x, y)) paint(image, x, y);
    }
  }
}

function line(image: SnipFrame, from: SnipPoint, to: SnipPoint, width: number) {
  const radius = width / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy || 1;
  fill(image, [from, to], radius, (x, y) => {
    const along = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / length));
    return Math.hypot(x - from.x - along * dx, y - from.y - along * dy) <= radius;
  });
}

function arrow(image: SnipFrame, from: SnipPoint, to: SnipPoint, width: number) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const head = width * 5;
  const corner = (turn: number) => ({
    x: to.x - head * Math.cos(angle + turn),
    y: to.y - head * Math.sin(angle + turn),
  });
  const left = corner(Math.PI / 7);
  const right = corner(-Math.PI / 7);
  // The shaft stops inside the head so its round end does not blunt the tip.
  line(
    image,
    from,
    { x: to.x - head * 0.6 * Math.cos(angle), y: to.y - head * 0.6 * Math.sin(angle) },
    width,
  );
  const side = (a: SnipPoint, b: SnipPoint, x: number, y: number) =>
    (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
  fill(image, [to, left, right], 0, (x, y) => {
    const signs = [side(to, left, x, y), side(left, right, x, y), side(right, to, x, y)];
    return signs.every((value) => value >= 0) || signs.every((value) => value <= 0);
  });
}

function pixelate(image: SnipFrame, from: SnipPoint, to: SnipPoint, block: number) {
  const area = box(from, to, image);
  for (let top = area.top; top < area.bottom; top += block) {
    for (let left = area.left; left < area.right; left += block) {
      const bottom = Math.min(area.bottom, top + block);
      const right = Math.min(area.right, left + block);
      const sum = [0, 0, 0, 0];
      for (let y = top; y < bottom; y += 1) {
        for (let x = left; x < right; x += 1) {
          const at = (y * image.width + x) * 4;
          for (let c = 0; c < 4; c += 1) sum[c]! += image.bgra[at + c]!;
        }
      }
      const count = (bottom - top) * (right - left);
      const average = sum.map((value) => Math.round(value / count));
      for (let y = top; y < bottom; y += 1) {
        for (let x = left; x < right; x += 1) image.bgra.set(average, (y * image.width + x) * 4);
      }
    }
  }
}

/** Draws in order, so a blur placed over an arrow hides the arrow too. Changes `image`. */
export function drawSnipShapes(
  image: SnipFrame,
  shapes: ReadonlyArray<SnipShape>,
  origin: SnipPoint,
  scale: number,
): void {
  const width = Math.max(2, Math.round(STROKE_DIP * scale));
  for (const shape of shapes) {
    const from = { x: shape.from.x - origin.x, y: shape.from.y - origin.y };
    const to = { x: shape.to.x - origin.x, y: shape.to.y - origin.y };
    if (shape.kind === "arrow") arrow(image, from, to, width);
    else if (shape.kind === "blur") {
      pixelate(image, from, to, Math.max(8, Math.round(BLUR_BLOCK_DIP * scale)));
    } else {
      const corners = [from, { x: to.x, y: from.y }, to, { x: from.x, y: to.y }];
      corners.forEach((corner, i) => line(image, corner, corners[(i + 1) % 4]!, width));
    }
  }
}
