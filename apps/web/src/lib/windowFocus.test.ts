import { afterEach, expect, it, vi } from "vite-plus/test";

import { installWindowFocusMark } from "./windowFocus";

afterEach(() => vi.unstubAllGlobals());

it("marks the page only while another program has the focus", () => {
  const marks = new Set<string>();
  let focused = true;
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  vi.stubGlobal("document", {
    hasFocus: () => focused,
    documentElement: {
      toggleAttribute: (name: string, on: boolean) => (on ? marks.add(name) : marks.delete(name)),
    },
  });

  installWindowFocusMark();
  expect(marks.has("data-window-unfocused")).toBe(false);

  focused = false;
  target.dispatchEvent(new Event("blur"));
  expect(marks.has("data-window-unfocused")).toBe(true);

  focused = true;
  target.dispatchEvent(new Event("focus"));
  expect(marks.has("data-window-unfocused")).toBe(false);

  // Focus moved into a frame of this page: blur fires, but the page still has the focus.
  target.dispatchEvent(new Event("blur"));
  expect(marks.has("data-window-unfocused")).toBe(false);
});
