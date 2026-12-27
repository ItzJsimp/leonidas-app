import { assert, it } from "vite-plus/test";

import { createSnipSession } from "./SnipSession.ts";
import type { SnipDisplay, SnipWindow } from "./SnipGeometry.ts";

const display: SnipDisplay = {
  id: 1,
  dipBounds: { x: 0, y: 0, width: 1000, height: 800 },
  physicalBounds: { x: 0, y: 0, width: 1000, height: 800 },
  scaleFactor: 1,
};
const windows: ReadonlyArray<SnipWindow> = [
  { id: 1, title: "Front", bounds: { x: 100, y: 100, width: 300, height: 200 } },
  { id: 2, title: "Back", bounds: { x: 0, y: 0, width: 800, height: 600 } },
];

const windowSession = () => {
  const session = createSnipSession({ displays: [display], windows });
  session.command("window", { x: 0, y: 0 });
  return session;
};

it("outlines the smallest control, else the window, else the screen, without a click", () => {
  const button = { x: 120, y: 120, width: 40, height: 32 };
  const panel = { x: 110, y: 110, width: 200, height: 100 };
  const session = createSnipSession({
    displays: [display],
    windows: [{ ...windows[0]!, children: [panel, button] }],
  });
  assert.deepStrictEqual(session.move({ x: 125, y: 125 }).highlight, button);
  assert.deepStrictEqual(session.move({ x: 200, y: 200 }).highlight, panel);
  assert.deepStrictEqual(session.move({ x: 395, y: 295 }).highlight, windows[0]!.bounds);
  assert.deepStrictEqual(session.move({ x: 900, y: 700 }).highlight, display.physicalBounds);
  session.down({ x: 125, y: 125 });
  assert.deepStrictEqual(session.up({ x: 126, y: 125 }), { kind: "selected", rect: button });
});

it("uses controls that arrive later, cut to their window, only for that window", () => {
  const session = createSnipSession({ displays: [display], windows });
  const point = { x: 150, y: 150 };
  assert.deepStrictEqual(session.lookupWindow(point)?.id, 1);
  session.addElements(2, [{ x: 140, y: 140, width: 40, height: 40 }]);
  assert.deepStrictEqual(session.move(point).highlight, windows[0]!.bounds);
  session.addElements(1, [{ x: 50, y: 140, width: 200, height: 40 }]);
  assert.deepStrictEqual(session.move(point).highlight, { x: 100, y: 140, width: 150, height: 40 });
  // A text run is too fine to aim at, so the panel around it stays the target.
  session.addElements(1, [{ x: 140, y: 145, width: 60, height: 18 }]);
  assert.strictEqual(session.move(point).highlight?.height, 40);
  // A panel that fills the window is the window, and a sliver is not a target.
  session.addElements(1, [
    { x: 102, y: 102, width: 296, height: 196 },
    { x: 300, y: 250, width: 4, height: 20 },
  ]);
  assert.strictEqual(session.move({ x: 301, y: 255 }).label, "Front");
});

it("asks for no controls in window mode or during a drag", () => {
  assert.strictEqual(windowSession().lookupWindow({ x: 150, y: 150 }), undefined);
  const session = createSnipSession({ displays: [display], windows });
  session.down({ x: 150, y: 150 });
  assert.strictEqual(session.lookupWindow({ x: 150, y: 150 }), undefined);
});

it("keeps drawn marks, undoes the last one, and finishes on the area drag", () => {
  const session = createSnipSession({ displays: [display], windows });
  const at = { x: 0, y: 0 };
  session.command("box", at);
  for (const x of [100, 200]) {
    session.down({ x, y: 100 });
    assert.strictEqual(session.up({ x: x + 50, y: 150 }), undefined);
  }
  session.command("undo", at);
  session.command("area", at);
  session.down({ x: 10, y: 10 });
  const outcome = session.up({ x: 400, y: 300 });
  assert.deepStrictEqual(outcome?.kind === "selected" && outcome.shapes, [
    { kind: "box", from: { x: 100, y: 100 }, to: { x: 150, y: 150 } },
  ]);
});

it("takes the screen from the toolbar button", () => {
  const session = createSnipSession({ displays: [display], windows });
  assert.deepStrictEqual(session.command("screen", { x: 5, y: 5 }), {
    kind: "selected",
    rect: display.physicalBounds,
  });
});

it("highlights the top window under the pointer", () => {
  const session = windowSession();
  const view = session.move({ x: 150, y: 150 });
  assert.deepStrictEqual(view.highlight, { x: 100, y: 100, width: 300, height: 200 });
  assert.strictEqual(view.label, "Front");
  assert.strictEqual(view.selection, undefined);
});

it("outlines the whole screen over empty desktop in window mode too", () => {
  const session = windowSession();
  assert.deepStrictEqual(session.move({ x: 950, y: 750 }).highlight, display.physicalBounds);
});

it("selects the hovered window on a click", () => {
  const session = windowSession();
  session.move({ x: 150, y: 150 });
  session.down({ x: 150, y: 150 });
  const outcome = session.up({ x: 151, y: 150 });
  assert.deepStrictEqual(outcome, {
    kind: "selected",
    rect: { x: 100, y: 100, width: 300, height: 200 },
  });
});

it("selects a dragged region and ignores the window under it", () => {
  const session = createSnipSession({ displays: [display], windows });
  session.down({ x: 500, y: 400 });
  const view = session.move({ x: 300, y: 300 });
  assert.deepStrictEqual(view.selection, { x: 300, y: 300, width: 200, height: 100 });
  assert.strictEqual(view.highlight, undefined);
  const outcome = session.up({ x: 300, y: 300 });
  assert.deepStrictEqual(outcome, {
    kind: "selected",
    rect: { x: 300, y: 300, width: 200, height: 100 },
  });
});

it("cancels on Esc and stays cancelled", () => {
  const session = createSnipSession({ displays: [display], windows });
  assert.deepStrictEqual(session.cancel(), { kind: "cancelled" });
  session.down({ x: 150, y: 150 });
  assert.strictEqual(session.up({ x: 150, y: 150 }), undefined);
});

it("ignores a pointer release that never had a press", () => {
  const session = createSnipSession({ displays: [display], windows });
  assert.strictEqual(session.up({ x: 150, y: 150 }), undefined);
});

it("keeps the drag inside the displays", () => {
  const session = createSnipSession({ displays: [display], windows });
  session.down({ x: 900, y: 700 });
  const outcome = session.up({ x: 1400, y: 1000 });
  assert.deepStrictEqual(outcome, {
    kind: "selected",
    rect: { x: 900, y: 700, width: 100, height: 100 },
  });
});
