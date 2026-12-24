import { describe, expect, it } from "vite-plus/test";

import { fileNameProblem } from "./fileName.logic";

describe("fileNameProblem", () => {
  it.each(["a.ts", ".env", "my notes.md", "src/deep/a.ts"])("accepts %s", (name) => {
    expect(fileNameProblem(name, true)).toBeNull();
  });
  it.each(["", "src/", "../a.ts", "/a.ts", "a.ts:hidden", "C:\\a.ts", "a.", "src//a.ts"])(
    "refuses %s",
    (name) => {
      expect(fileNameProblem(name, true)).not.toBeNull();
    },
  );
  it("refuses a folder in a rename", () => {
    expect(fileNameProblem("src/a.ts", false)).not.toBeNull();
  });
});
