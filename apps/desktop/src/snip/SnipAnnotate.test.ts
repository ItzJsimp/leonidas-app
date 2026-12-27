import { assert, it } from "vite-plus/test";

import { drawSnipShapes } from "./SnipAnnotate.ts";

const blank = () => ({ width: 100, height: 100, bgra: Buffer.alloc(100 * 100 * 4) });
const red = (image: ReturnType<typeof blank>, x: number, y: number) =>
  image.bgra[(y * image.width + x) * 4 + 2] === 0xff;

it("draws a box outline and leaves the middle alone, relative to the image origin", () => {
  const image = blank();
  drawSnipShapes(
    image,
    [{ kind: "box", from: { x: 110, y: 210 }, to: { x: 180, y: 280 } }],
    { x: 100, y: 200 },
    1,
  );
  assert.isTrue(red(image, 40, 10));
  assert.isFalse(red(image, 40, 40));
});

it("draws an arrow with a head wider than its shaft", () => {
  const image = blank();
  drawSnipShapes(
    image,
    [{ kind: "arrow", from: { x: 10, y: 50 }, to: { x: 90, y: 50 } }],
    { x: 0, y: 0 },
    1,
  );
  assert.isTrue(red(image, 40, 50));
  assert.isFalse(red(image, 40, 55));
  assert.isTrue(red(image, 77, 55));
});

it("blurs only the chosen area, and survives a shape outside the image", () => {
  const image = blank();
  image.bgra.fill(200, 0, 4);
  drawSnipShapes(
    image,
    [{ kind: "blur", from: { x: -20, y: -20 }, to: { x: 14, y: 14 } }],
    { x: 0, y: 0 },
    1,
  );
  assert.strictEqual(image.bgra[0], 1);
  assert.strictEqual(image.bgra[20 * 4], 0);
});
