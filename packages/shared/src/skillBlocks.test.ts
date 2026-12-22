import { describe, expect, it } from "vite-plus/test";

import {
  allowSkillMessage,
  blockedSkillsFrom,
  isSkillBlocked,
  stopSkillMessage,
} from "./skillBlocks.ts";

describe("skill blocks", () => {
  it("keeps the last word on each skill", () => {
    const texts = [stopSkillMessage("grill-me"), stopSkillMessage("pr"), allowSkillMessage("pr")];
    expect(blockedSkillsFrom(texts)).toEqual(["grill-me"]);
  });

  it("reads a sentence only when it has its own line", () => {
    const stop = stopSkillMessage("pr");
    expect(blockedSkillsFrom([`Keep going.\r\n${stop}\r\nThanks.`])).toEqual(["pr"]);
    expect(blockedSkillsFrom([`Why does it say "${stop}"`])).toEqual([]);
  });

  it("applies later text to an earlier list", () => {
    expect(blockedSkillsFrom([allowSkillMessage("pr")], ["pr", "ship"])).toEqual(["ship"]);
  });

  it("matches a plugin skill by its own name", () => {
    expect(isSkillBlocked("leonidas-core:Grill-Me", ["grill-me"])).toBe(true);
    expect(isSkillBlocked("/grill-me", ["grill-me"])).toBe(true);
    expect(isSkillBlocked("grill", ["grill-me"])).toBe(false);
    expect(isSkillBlocked(undefined, ["grill-me"])).toBe(false);
  });
});
