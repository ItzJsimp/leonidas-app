import { contextBridge, ipcRenderer } from "electron";

import {
  SNIP_OVERLAY_EVENT_CHANNEL,
  SNIP_OVERLAY_FRAME_CHANNEL,
  SNIP_OVERLAY_VIEW_CHANNEL,
} from "./ipc/channels.ts";
import type { SnipOverlayFrame } from "./snip/SnipOverlay.ts";

// This preload belongs only to the snip overlay page. It draws the frozen screen, forwards pointer
// events and receives the view. The pixels stay here: a trip through the bridge would copy them again.
let onFrame: ((frame: Omit<SnipOverlayFrame, "bgra">) => void) | undefined;

ipcRenderer.on(SNIP_OVERLAY_FRAME_CHANNEL, (_event, message: SnipOverlayFrame | null) => {
  const canvas = document.querySelector<HTMLCanvasElement>("#frame")!;
  if (!message) {
    // An empty canvas frees the frozen screen between snips.
    canvas.width = canvas.height = 0;
    return;
  }
  const { bgra, ...frame } = message;
  canvas.width = frame.width;
  canvas.height = frame.height;
  const pixels = new VideoFrame(bgra as Uint8Array<ArrayBuffer>, {
    format: "BGRX",
    codedWidth: frame.width,
    codedHeight: frame.height,
    timestamp: 0,
  });
  canvas.getContext("2d", { alpha: false })!.drawImage(pixels, 0, 0);
  pixels.close();
  onFrame?.(frame);
  const painted = () =>
    ipcRenderer.send(SNIP_OVERLAY_EVENT_CHANNEL, { type: "painted", x: 0, y: 0 });
  // The second frame starts after the first one is on its way to the screen.
  if (frame.awake) requestAnimationFrame(() => requestAnimationFrame(painted));
  else painted();
});

contextBridge.exposeInMainWorld("snipOverlay", {
  send: (event: unknown) => ipcRenderer.send(SNIP_OVERLAY_EVENT_CHANNEL, event),
  onFrame: (listener: typeof onFrame) => {
    onFrame = listener;
  },
  onView: (listener: (view: unknown) => void) => {
    ipcRenderer.on(SNIP_OVERLAY_VIEW_CHANNEL, (_event, view: unknown) => listener(view));
  },
});
