import { describe, expect, it } from "@effect/vitest";

import { editDoneWhen } from "./doneWhenEdit.ts";

const body = `Intro.\n\n## Done when\n- [ ] one\n- [x] two\n- [ ] three\n\n## Activity\n- 2026-12-01 a: made it\n`;
const gates = (text: string) =>
  [...text.matchAll(/^- \[([ x])\] (.*)$/gm)].map((m) => `${m[1]}${m[2]}`);

describe("editDoneWhen", () => {
  it("adds, edits and removes items and keeps the ticks", () => {
    const out = editDoneWhen(body, [
      { op: "add", text: "four" },
      { op: "edit", item: 1, text: "uno" },
      { op: "remove", item: 3 },
    ]);
    expect(gates(out.body)).toEqual([" uno", "xtwo", " four"]);
    expect(out.summary).toEqual(["added gate 4", "edited gate 1", "removed gate 3"]);
    expect(out.body).toContain("## Activity\n- 2026-12-01 a: made it");
  });

  it("moves an item with its tick", () => {
    const out = editDoneWhen(body, [{ op: "move", item: 2, to: 1 }]);
    expect(gates(out.body)).toEqual(["xtwo", " one", " three"]);
  });

  it("creates the section before Activity when the card has none", () => {
    const out = editDoneWhen("Intro.\n\n## Activity\n- x\n", [{ op: "add", text: "first" }]);
    expect(out.body).toBe("Intro.\n\n## Done when\n- [ ] first\n\n## Activity\n- x\n");
  });

  it("returns the body unchanged when nothing differs, and rejects a bad item", () => {
    expect(editDoneWhen(body, [{ op: "edit", item: 1, text: "one" }])).toEqual({
      body,
      summary: [],
    });
    expect(() => editDoneWhen(body, [{ op: "remove", item: 9 }])).toThrow(/checklist_item/);
  });
});
