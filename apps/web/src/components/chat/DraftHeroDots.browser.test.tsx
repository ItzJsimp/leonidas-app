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

// Fixes the pointer type so a touch test machine does not hide the drift. Disposing
// restores the browser functions and the Calm motion value.
function setup(calmMotion: boolean) {
  settings.calmMotion = calmMotion;
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList);
  return {
    raf: vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1),
    caf: vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {}),
    [Symbol.dispose]() {
      settings.calmMotion = false;
      vi.restoreAllMocks();
    },
  };
}

describe("DraftHeroDots and the Calm motion setting", () => {
  it("is off by default", () => {
    expect(DEFAULT_CLIENT_SETTINGS.calmMotion).toBe(false);
  });

  it("drifts when Calm motion is off", async () => {
    using frames = setup(false);
    await using _screen = await render(<DraftHeroDots />, { router: false });
    expect(frames.raf).toHaveBeenCalled();
  });

  it("stays still when Calm motion is on", async () => {
    using frames = setup(true);
    await using _screen = await render(<DraftHeroDots />, { router: false });
    expect(frames.raf).not.toHaveBeenCalled();
  });

  it("stops the drift when Calm motion turns on", async () => {
    using frames = setup(false);
    await using screen = await render(<DraftHeroDots />, { router: false });
    frames.raf.mockClear();
    frames.caf.mockClear();
    settings.calmMotion = true;
    await screen.rerender(<DraftHeroDots />);
    expect(frames.caf).toHaveBeenCalled();
    expect(frames.raf).not.toHaveBeenCalled();
  });
});
