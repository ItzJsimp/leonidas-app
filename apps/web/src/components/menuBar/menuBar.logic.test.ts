import { describe, expect, it } from "vite-plus/test";

import { keyboardInitForShortcut, MENUS } from "./menuBar.logic";

const mod = {
  key: "k",
  modKey: true,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: true,
};

describe("keyboardInitForShortcut", () => {
  it("maps mod to ctrl on Windows and meta on Mac", () => {
    expect(keyboardInitForShortcut(mod, false)).toMatchObject({
      ctrlKey: true,
      metaKey: false,
      shiftKey: true,
    });
    expect(keyboardInitForShortcut(mod, true)).toMatchObject({ ctrlKey: false, metaKey: true });
  });
});

describe("MENUS", () => {
  it("has the eight menus in order", () => {
    expect(MENUS.map((m) => m.label)).toEqual([
      "File",
      "Edit",
      "View",
      "Chat",
      "Tasks",
      "Tools",
      "Window",
      "Help",
    ]);
  });
});
