import { describe, expect, it } from "vite-plus/test";

import {
  parseShortcutsEnabled,
  resolveShortcut,
  serializeShortcutsEnabled,
  SHORTCUT_ROWS,
  type ShortcutEvent,
} from "./taskShortcuts.logic";

const press = (key: string, extra: Partial<ShortcutEvent> = {}): ShortcutEvent => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  inEditable: false,
  ...extra,
});

describe("resolveShortcut", () => {
  it("maps each single key to its action while shortcuts are on", () => {
    expect(resolveShortcut(press("/"), true)).toBe("search");
    expect(resolveShortcut(press("n"), true)).toBe("new");
    expect(resolveShortcut(press("j"), true)).toBe("next");
    expect(resolveShortcut(press("k"), true)).toBe("previous");
    expect(resolveShortcut(press("x"), true)).toBe("toggleSelect");
    expect(resolveShortcut(press("?"), true)).toBe("help");
  });

  it("does nothing for any key once the user turns shortcuts off (WCAG 2.1.4)", () => {
    for (const key of ["/", "n", "j", "k", "x", "?"]) {
      expect(resolveShortcut(press(key), false)).toBeNull();
    }
  });

  it("leaves keys typed into a field or dialog alone", () => {
    expect(resolveShortcut(press("n", { inEditable: true }), true)).toBeNull();
  });

  it("leaves a key with a modifier to the browser", () => {
    expect(resolveShortcut(press("n", { ctrlKey: true }), true)).toBeNull();
    expect(resolveShortcut(press("j", { metaKey: true }), true)).toBeNull();
    expect(resolveShortcut(press("k", { altKey: true }), true)).toBeNull();
  });

  it("ignores keys that have no action", () => {
    expect(resolveShortcut(press("q"), true)).toBeNull();
  });
});

describe("saved switch", () => {
  it("defaults to on and reads off", () => {
    expect(parseShortcutsEnabled(null)).toBe(true);
    expect(parseShortcutsEnabled("on")).toBe(true);
    expect(parseShortcutsEnabled("garbage")).toBe(true);
    expect(parseShortcutsEnabled("off")).toBe(false);
  });

  it("round trips", () => {
    expect(parseShortcutsEnabled(serializeShortcutsEnabled(false))).toBe(false);
    expect(parseShortcutsEnabled(serializeShortcutsEnabled(true))).toBe(true);
  });
});

describe("keyboard map rows", () => {
  it("lists every single-character shortcut that the toggle controls", () => {
    const toggled = SHORTCUT_ROWS.filter((row) => !row.alwaysOn).flatMap((row) => row.keys);
    expect(toggled.toSorted()).toEqual(["/", "?", "j", "k", "n", "x"]);
  });
});
