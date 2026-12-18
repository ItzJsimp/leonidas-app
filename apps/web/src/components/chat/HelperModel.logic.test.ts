import { describe, expect, it } from "vite-plus/test";

import { helperModelLine } from "./HelperModel.logic";

describe("helperModelLine", () => {
  it("shows the model and its effort", () => {
    expect(
      helperModelLine({ model: "claude-haiku-5-5", options: [{ id: "effort", value: "low" }] }),
    ).toBe("claude-haiku-5-5 · low");
  });

  it("shows the model alone when no effort option is set", () => {
    expect(helperModelLine({ model: "gpt-5-codex" })).toBe("gpt-5-codex");
    expect(helperModelLine({ model: "m", options: [{ id: "fastMode", value: true }] })).toBe("m");
  });
});
