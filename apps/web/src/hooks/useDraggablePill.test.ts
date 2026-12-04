import { expect, it } from "vite-plus/test";

import { clampDrag } from "./useDraggablePill";

it("keeps a drag inside the room each way", () => {
  expect(clampDrag(-500, 120, 800)).toBe(-120);
  expect(clampDrag(900, 120, 800)).toBe(800);
  expect(clampDrag(40, 120, 800)).toBe(40);
});
