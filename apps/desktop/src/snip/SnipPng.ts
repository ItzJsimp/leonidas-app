// @effect-diagnostics nodeBuiltinImport:off -- zlib compresses on its own thread, which Electron's PNG encoder cannot do.
import * as NodeUtil from "node:util";
import * as NodeZlib from "node:zlib";

import type { SnipFrame } from "./SnipCompose.ts";

const deflate = NodeUtil.promisify(NodeZlib.deflate);
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const FILTER_UP = 2;

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.allocUnsafe(data.byteLength + 12);
  out.writeUInt32BE(data.byteLength, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  out.writeUInt32BE(NodeZlib.crc32(out.subarray(4, data.byteLength + 8)), data.byteLength + 8);
  return out;
}

/** Encodes an opaque RGB PNG. Only the row filter runs on the calling thread. */
export async function encodeSnipPng({ width, height, bgra }: SnipFrame): Promise<Buffer> {
  const rows = Buffer.allocUnsafe(height * (width * 3 + 1));
  const stride = width * 4;
  let out = 0;
  for (let y = 0; y < height; y += 1) {
    rows[out++] = y === 0 ? 0 : FILTER_UP;
    let at = y * stride;
    // Each byte is stored as the difference from the pixel above. The buffer wraps it to 8 bits.
    for (const end = at + stride; at < end; at += 4) {
      if (y === 0) {
        rows[out] = bgra[at + 2]!;
        rows[out + 1] = bgra[at + 1]!;
        rows[out + 2] = bgra[at]!;
      } else {
        rows[out] = bgra[at + 2]! - bgra[at + 2 - stride]!;
        rows[out + 1] = bgra[at + 1]! - bgra[at + 1 - stride]!;
        rows[out + 2] = bgra[at]! - bgra[at - stride]!;
      }
      out += 3;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", await deflate(rows, { level: 1 })),
    chunk("IEND", new Uint8Array()),
  ]);
}
