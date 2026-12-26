// Copies each Windows display with GDI. `desktopCapturer` takes 5 to 10 times as long.
import type { SnipCapture, SnipFrame } from "./SnipCompose.ts";
import type { SnipDisplay } from "./SnipGeometry.ts";

const SRCCOPY = 0x00cc0020;
const MONITOR_DEFAULTTONEAREST = 2;
const BYTES_PER_PIXEL = 4;

/** A BITMAPINFOHEADER for 32-bit rows from the top down. */
function bitmapHeader(width: number, height: number): Buffer {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(header.byteLength, 0);
  header.writeInt32LE(width, 4);
  header.writeInt32LE(-height, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(BYTES_PER_PIXEL * 8, 14);
  return header;
}

/** A POINT passed by value: x in the low half, y in the high half. */
function packPoint(x: number, y: number): bigint {
  return (BigInt.asUintN(32, BigInt(y)) << 32n) | BigInt.asUintN(32, BigInt(x));
}

let grabberPromise: Promise<(display: SnipDisplay) => SnipCapture> | undefined;

/** Loads the Win32 calls. Called early, so the first snip does not wait for it. */
export function loadGrabber() {
  grabberPromise ??= import("ffi-rs").then(({ DataType, load, open }) => {
    const user32 = "leonidas-snip-capture-user32";
    const gdi32 = "leonidas-snip-capture-gdi32";
    open({ library: user32, path: "user32.dll" });
    open({ library: gdi32, path: "gdi32.dll" });
    const { BigInt: handle, Boolean: bool, I32, U32, U8Array } = DataType;

    /** Electron rounds a display from its DIP size. Windows knows the true size. */
    const monitorSize = ({ physicalBounds: rect }: SnipDisplay) => {
      const monitor = load({
        library: user32,
        funcName: "MonitorFromPoint",
        retType: handle,
        paramsType: [handle, U32],
        paramsValue: [
          BigInt.asIntN(
            64,
            packPoint(Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)),
          ),
          MONITOR_DEFAULTTONEAREST,
        ],
      });
      const info = Buffer.alloc(40);
      info.writeUInt32LE(info.byteLength, 0);
      const known = load({
        library: user32,
        funcName: "GetMonitorInfoW",
        retType: bool,
        paramsType: [handle, U8Array],
        paramsValue: [monitor, info],
      });
      return known
        ? {
            width: info.readInt32LE(12) - info.readInt32LE(4),
            height: info.readInt32LE(16) - info.readInt32LE(8),
          }
        : { width: rect.width, height: rect.height };
    };

    const copyScreen = async (
      { physicalBounds: { x, y } }: SnipDisplay,
      width: number,
      height: number,
    ): Promise<SnipFrame> => {
      const screen = load({
        library: user32,
        funcName: "GetDC",
        retType: handle,
        paramsType: [handle],
        paramsValue: [0n],
      });
      const memory = load({
        library: gdi32,
        funcName: "CreateCompatibleDC",
        retType: handle,
        paramsType: [handle],
        paramsValue: [screen],
      });
      const bitmap = load({
        library: gdi32,
        funcName: "CreateCompatibleBitmap",
        retType: handle,
        paramsType: [handle, I32, I32],
        paramsValue: [screen, width, height],
      }) as bigint;
      const select = (object: bigint) =>
        load({
          library: gdi32,
          funcName: "SelectObject",
          retType: handle,
          paramsType: [handle, handle],
          paramsValue: [memory, object],
        }) as bigint;
      try {
        const previous = select(bitmap);
        // The two slow calls run on their own thread, so displays copy side by side.
        const copied = await load({
          library: gdi32,
          funcName: "BitBlt",
          retType: bool,
          paramsType: [handle, I32, I32, I32, I32, handle, I32, I32, U32],
          paramsValue: [memory, 0, 0, width, height, screen, x, y, SRCCOPY],
          runInNewThread: true,
        });
        select(previous);
        const header = bitmapHeader(width, height);
        const bgra = Buffer.allocUnsafeSlow(width * height * BYTES_PER_PIXEL);
        const rows = await load({
          library: gdi32,
          funcName: "GetDIBits",
          retType: I32,
          paramsType: [handle, handle, U32, U32, U8Array, U8Array, U32],
          paramsValue: [screen, bitmap, 0, height, bgra, header, 0],
          runInNewThread: true,
        });
        // Reading the header here also keeps it alive: the copy thread holds only its address.
        if (!copied || rows !== -header.readInt32LE(8))
          throw new Error("Windows did not copy the screen.");
        return { width, height, bgra };
      } finally {
        for (const [funcName, object] of [
          ["DeleteObject", bitmap],
          ["DeleteDC", memory],
        ] as const) {
          load({
            library: gdi32,
            funcName,
            retType: bool,
            paramsType: [handle],
            paramsValue: [object],
          });
        }
        load({
          library: user32,
          funcName: "ReleaseDC",
          retType: I32,
          paramsType: [handle, handle],
          paramsValue: [0n, screen],
        });
      }
    };

    return (display) => {
      const { width, height } = monitorSize(display);
      return { width, height, frame: copyScreen(display, width, height) };
    };
  });
  return grabberPromise;
}

/**
 * Copies every display, the first one first. Resolves when that one is ready, so its overlay can
 * open while the others still copy. Throws when Windows refuses, so the caller can fall back.
 */
export async function captureWindowsFrames(
  displays: ReadonlyArray<SnipDisplay>,
): Promise<ReadonlyMap<number, SnipCapture>> {
  const grab = await loadGrabber();
  const captures = displays.map((display) => [display.id, grab(display)] as const);
  // A later display that fails stays without an overlay. The others still work.
  for (const [, capture] of captures) capture.frame.catch(() => undefined);
  await captures[0]?.[1].frame;
  return new Map(captures);
}
