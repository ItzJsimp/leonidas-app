import { describe, expect, it } from "vite-plus/test";

import { blockCopyHash, quoteSource } from "./blockCopies";

describe("block copies", () => {
  it("copies a quote without its markers and keeps a nested quote", () => {
    expect(quoteSource("> Write five prompts.\n>\n> > inner\n  > indented")).toBe(
      "Write five prompts.\n\n> inner\nindented",
    );
  });

  it("gives the same text one fingerprint", () => {
    expect(blockCopyHash("prompt")).toBe(blockCopyHash("prompt"));
    expect(blockCopyHash("prompt")).not.toBe(blockCopyHash("prompt\n"));
  });
});
