import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

const settings = vi.hoisted(() => ({ calmMotion: false }));
vi.mock(import("../../hooks/useSettings"), async (importOriginal) => ({
  ...(await importOriginal()),
  useClientSettings: ((select?: (value: unknown) => unknown) =>
    select ? select({ calmMotion: settings.calmMotion }) : settings) as never,
}));

import { DraftHeroDots } from "./DraftHeroDots";
import { HERO_DOT_COUNT } from "./heroDots";
import { SNOWFLAKE_COUNT } from "./snowField";

// Fixes the pointer type and the focus so the test machine does not hide the drift. Disposing
// restores the browser functions and the Calm motion value.
function setup(calmMotion: boolean) {
  settings.calmMotion = calmMotion;
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList);
  // The test page is a frame without the focus.
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  return {
    raf: vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1),
    caf: vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {}),
    [Symbol.dispose]() {
      settings.calmMotion = false;
      vi.restoreAllMocks();
    },
  };
}

// Tests load no Tailwind, so size the canvas the way `absolute inset-0 size-full` does.
async function renderSized() {
  const screen = await render(<DraftHeroDots />, { router: false });
  screen.container.style.cssText = "position: relative; width: 300px; height: 150px";
  screen.container.querySelector("canvas")!.style.cssText =
    "position: absolute; width: 100%; height: 100%";
  return screen;
}

describe("DraftHeroDots and the Calm motion setting", () => {
  it("is off by default", () => {
    expect(DEFAULT_CLIENT_SETTINGS.calmMotion).toBe(false);
  });

  it("drifts when Calm motion is off", async () => {
    using frames = setup(false);
    await using _screen = await render(<DraftHeroDots />, { router: false });
    await vi.waitFor(() => expect(frames.raf).toHaveBeenCalled());
  });

  it("stays still when Calm motion is on", async () => {
    using frames = setup(true);
    await using _screen = await render(<DraftHeroDots />, { router: false });
    expect(frames.raf).not.toHaveBeenCalled();
  });

  it("stops the drift when Calm motion turns on", async () => {
    using frames = setup(false);
    await using screen = await render(<DraftHeroDots />, { router: false });
    await vi.waitFor(() => expect(frames.raf).toHaveBeenCalled());
    frames.raf.mockClear();
    frames.caf.mockClear();
    settings.calmMotion = true;
    await screen.rerender(<DraftHeroDots />);
    expect(frames.caf).toHaveBeenCalled();
    expect(frames.raf).not.toHaveBeenCalled();
  });

  it("runs only while the dots are on screen", async () => {
    using frames = setup(false);
    await using screen = await renderSized();
    await vi.waitFor(() => expect(frames.raf).toHaveBeenCalled());

    frames.caf.mockClear();
    screen.container.style.display = "none";
    await vi.waitFor(() => expect(frames.caf).toHaveBeenCalled());

    frames.raf.mockClear();
    screen.container.style.display = "";
    await vi.waitFor(() => expect(frames.raf).toHaveBeenCalled());
  });

  it("stops when the chat is squeezed to zero width", async () => {
    using frames = setup(false);
    await using screen = await renderSized();
    await vi.waitFor(() => expect(frames.raf).toHaveBeenCalled());

    frames.caf.mockClear();
    screen.container.style.width = "0";
    await vi.waitFor(() => expect(frames.caf).toHaveBeenCalled());
  });

  it("stops while the window is hidden", async () => {
    using frames = setup(false);
    await using _screen = await render(<DraftHeroDots />, { router: false });
    await vi.waitFor(() => expect(frames.raf).toHaveBeenCalled());

    frames.caf.mockClear();
    frames.raf.mockClear();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(frames.caf).toHaveBeenCalled();
    expect(frames.raf).not.toHaveBeenCalled();
  });

  it("stops while another program has the focus", async () => {
    using frames = setup(false);
    const focus = vi.mocked(document.hasFocus);
    await using _screen = await render(<DraftHeroDots />, { router: false });
    await vi.waitFor(() => expect(frames.raf).toHaveBeenCalled());

    frames.caf.mockClear();
    frames.raf.mockClear();
    focus.mockReturnValue(false);
    window.dispatchEvent(new Event("blur"));
    expect(frames.caf).toHaveBeenCalled();
    expect(frames.raf).not.toHaveBeenCalled();

    focus.mockReturnValue(true);
    window.dispatchEvent(new Event("focus"));
    expect(frames.raf).toHaveBeenCalled();
  });

  it("draws snow only while the Snowfall theme is painted", async () => {
    using _frames = setup(true);
    const drawn = vi.spyOn(CanvasRenderingContext2D.prototype, "drawImage");
    const root = document.documentElement;
    const before = root.dataset.themeId;
    root.dataset.themeId = "leonidas";
    try {
      await using _screen = await render(<DraftHeroDots />, { router: false });
      await vi.waitFor(() => expect(drawn).toHaveBeenCalledTimes(HERO_DOT_COUNT));

      drawn.mockClear();
      root.dataset.themeId = "snowfall";
      await vi.waitFor(() => expect(drawn).toHaveBeenCalledTimes(SNOWFLAKE_COUNT));
    } finally {
      if (before === undefined) delete root.dataset.themeId;
      else root.dataset.themeId = before;
    }
  });
});
