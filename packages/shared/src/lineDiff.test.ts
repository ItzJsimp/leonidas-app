import { describe, expect, it } from "vite-plus/test";

import { countChanges, lineDiff } from "./lineDiff.ts";

describe("lineDiff", () => {
  it("marks added, removed and unchanged lines in file order", () => {
    const lines = lineDiff("a\nb\nc", "a\nB\nc\nd")!;
    expect(lines.map((line) => `${line.kind}:${line.text}`)).toEqual([
      "same:a",
      "del:b",
      "add:B",
      "same:c",
      "add:d",
    ]);
    expect(countChanges(lines)).toEqual({ added: 2, removed: 1 });
  });

  it("treats Windows line ends like Unix ones", () => {
    expect(countChanges(lineDiff("a\r\nb", "a\nb")!)).toEqual({ added: 0, removed: 0 });
  });

  it("gives up on a very long file instead of freezing", () => {
    const long = Array.from({ length: 2001 }, (_, i) => `${i}`).join("\n");
    expect(lineDiff(long, "x")).toBeNull();
  });
});
