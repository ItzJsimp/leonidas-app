// @effect-diagnostics nodeBuiltinImport:off -- The test reads the PNG back with zlib.
import * as NodeZlib from "node:zlib";

import { assert, it } from "vite-plus/test";

import { encodeSnipPng } from "./SnipPng.ts";

it("writes a PNG that decodes back to the same pixels", async () => {
  const width = 5;
  const height = 4;
  const bgra = Buffer.from(
    Array.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 37) % 256)),
  );
  const png = await encodeSnipPng({ width, height, bgra });
  assert.strictEqual(png.subarray(1, 4).toString("latin1"), "PNG");
  assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height]);

  const size = png.readUInt32BE(33);
  assert.strictEqual(png.subarray(37, 41).toString("latin1"), "IDAT");
  assert.strictEqual(png.readUInt32BE(41 + size), NodeZlib.crc32(png.subarray(37, 41 + size)));
  const rows = NodeZlib.inflateSync(png.subarray(41, 41 + size));
  const stride = width * 3 + 1;
  const pixels: number[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width * 3; x += 1) {
      const above = rows[y * stride] === 2 ? pixels[(y - 1) * width * 3 + x]! : 0;
      pixels.push((rows[y * stride + 1 + x]! + above) & 255);
    }
  }
  const expected = Array.from({ length: width * height }, (_, i) => [
    bgra[i * 4 + 2]!,
    bgra[i * 4 + 1]!,
    bgra[i * 4]!,
  ]).flat();
  assert.deepStrictEqual(pixels, expected);
});
