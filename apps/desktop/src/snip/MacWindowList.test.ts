import { assert, it } from "vite-plus/test";

import { listMacWindows } from "./MacWindowList.ts";
import { macSnipDisplays } from "./SnipGeometry.ts";

const displays = macSnipDisplays([
  { id: 1, bounds: { x: 0, y: 0, width: 1512, height: 982 }, scaleFactor: 2 },
  { id: 2, bounds: { x: 1512, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
]);

it("lays out Retina and plain displays so their pixels never overlap", () => {
  assert.deepStrictEqual(
    displays.map((display) => display.physicalBounds),
    [
      { x: 0, y: 0, width: 3024, height: 1964 },
      { x: 3024, y: 0, width: 1920, height: 1080 },
    ],
  );
});

it("scales each window by the display that holds it, and drops bad or off-screen rows", async () => {
  const listed = [
    { id: 5, title: "Retina", bounds: { x: 10, y: 20, width: 100, height: 50 } },
    { id: 6, title: "Plain", bounds: { x: 1612, y: 20, width: 100, height: 50 } },
    { id: 7, title: "Gone", bounds: { x: -900, y: 0, width: 10, height: 10 } },
    { id: 8, title: "Broken", bounds: { x: 0 } },
  ];
  const windows = await listMacWindows(displays, async () => JSON.stringify(listed));
  assert.deepStrictEqual(
    windows.map((window) => [window.title, window.bounds]),
    [
      ["Retina", { x: 20, y: 40, width: 200, height: 100 }],
      ["Plain", { x: 3124, y: 20, width: 100, height: 50 }],
    ],
  );
});

it("returns no windows when the lookup fails", async () => {
  assert.deepStrictEqual(
    await listMacWindows(displays, async () => {
      throw new Error("no osascript");
    }),
    [],
  );
});
