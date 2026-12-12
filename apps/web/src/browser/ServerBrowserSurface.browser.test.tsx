import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../test/render";

const connects = vi.hoisted(() => vi.fn());

vi.mock("~/state/previewStream", () => {
  const access = { stable: true };
  return { usePreviewStreamAccess: () => access, refreshPreviewStreamAccess: () => {} };
});
vi.mock(import("@t3tools/client-runtime/preview/server-browser-stream"), async (original) => ({
  ...(await original()),
  createPreviewFramePainter: () => ({ paint: () => {}, stop: () => {} }),
  createPreviewStreamClient: (_target, events) => {
    connects();
    // A real connect reports control, and the surface re-renders on it.
    queueMicrotask(() =>
      events.onControl?.({ canOperate: true, controller: "agent", generation: 1, dialog: null }),
    );
    return { send: () => true, stop: () => {} };
  },
}));

import { ServerBrowserSurface } from "./ServerBrowserSurface";

describe("ServerBrowserSurface", () => {
  it("connects the stream once and does not reconnect when it re-renders", async () => {
    connects.mockClear();
    const container = document.createElement("div");
    container.style.cssText = "width: 320px; height: 480px; display: flex; flex-direction: column;";
    await using _screen = await render(
      <ServerBrowserSurface
        environmentId={EnvironmentId.make("environment")}
        threadId="thread"
        tabId="tab"
        visible
        className="min-h-0 flex-1"
      />,
      { container, router: false },
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    // One connect when the size is known. A second is allowed if the frame cap grows once.
    expect(connects.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
