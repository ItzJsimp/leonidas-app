// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";

const settings = vi.hoisted(() => ({ value: {} as typeof DEFAULT_CLIENT_SETTINGS }));
vi.mock("../../hooks/useSettings", () => ({
  useClientSettings: (select?: (s: typeof DEFAULT_CLIENT_SETTINGS) => unknown) =>
    select ? select(settings.value) : settings.value,
}));
vi.mock("~/lib/observeResize", () => ({ observeResize: () => () => {} }));
import { DraftHeroDots } from "./DraftHeroDots";

const context = {
  clearRect: vi.fn(),
  drawImage: vi.fn(),
  fillRect: vi.fn(),
  createRadialGradient: () => ({ addColorStop: vi.fn() }),
};

let host: HTMLDivElement;
let root: Root;
let raf: ReturnType<typeof vi.fn>;
let caf: ReturnType<typeof vi.fn>;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  settings.value = { ...DEFAULT_CLIENT_SETTINGS };
  raf = vi.fn(() => 1);
  vi.stubGlobal("requestAnimationFrame", raf);
  caf = vi.fn();
  vi.stubGlobal("cancelAnimationFrame", caf);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("DraftHeroDots and the Calm motion setting", () => {
  it("is off by default", () => {
    expect(DEFAULT_CLIENT_SETTINGS.calmMotion).toBe(false);
  });

  it("drifts when Calm motion is off", async () => {
    await act(async () => root.render(<DraftHeroDots />));
    expect(raf).toHaveBeenCalled();
  });

  it("stays still when Calm motion is on", async () => {
    settings.value = { ...DEFAULT_CLIENT_SETTINGS, calmMotion: true };
    await act(async () => root.render(<DraftHeroDots />));
    expect(raf).not.toHaveBeenCalled();
  });

  it("stops the drift when Calm motion turns on", async () => {
    await act(async () => root.render(<DraftHeroDots />));
    raf.mockClear();
    caf.mockClear();
    settings.value = { ...DEFAULT_CLIENT_SETTINGS, calmMotion: true };
    await act(async () => root.render(<DraftHeroDots />));
    expect(caf).toHaveBeenCalled();
    expect(raf).not.toHaveBeenCalled();
  });
});
