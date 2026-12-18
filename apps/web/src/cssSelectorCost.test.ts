// @effect-diagnostics nodeBuiltinImport:off - reads the stylesheets on disk.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

// The no-unscoped-has lint rule covers class names in TSX. This covers the CSS files it cannot read.
// A :has() anchored on <html>, <body> or :root makes Chrome restyle the whole page on every DOM
// change. One such rule made each chat switch about 115 ms slower (perf/2026-12-18-chat-speed).
const ROOT_HAS = /(^|[\s,(>])(html|body|:root)(\[[^\]]*\]|\.[\w-]+)*:has\(/m;

describe("CSS selector cost", () => {
  it("never anchors :has() on html, body or :root in a stylesheet", () => {
    const offenders = NodeFS.readdirSync(import.meta.dirname, {
      recursive: true,
      encoding: "utf8",
    })
      .filter((file) => file.endsWith(".css"))
      .filter((file) =>
        ROOT_HAS.test(NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8")),
      );
    expect(offenders).toEqual([]);
  });

  it("flags the slow pattern", () => {
    const has = ":has(";
    expect(ROOT_HAS.test(`body${has}[data-x="1"]) .y {}`)).toBe(true);
    expect(ROOT_HAS.test(`html.dark${has}.x) .y {}`)).toBe(true);
    expect(ROOT_HAS.test(`  :root${has}.x) {}`)).toBe(true);
    expect(ROOT_HAS.test("html[data-x] .y {}")).toBe(false);
    expect(ROOT_HAS.test(`.group${has}.x) .y {}`)).toBe(false);
  });
});
