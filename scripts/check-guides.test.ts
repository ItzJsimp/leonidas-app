// @effect-diagnostics nodeBuiltinImport:off - Tests exercise the dependency-free guide check.
import * as NodeFS from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { checkGuides, groupIds, guideIds, tabIds } from "./check-guides.ts";

const RAIL = `
export const RAIL_GROUP_LABELS = {
  home: "Main",
  brain: "Brain",
};
const MAIN = [
  item("home", "chat", "Leonidas Chat", "/"),
  item("brain", "memory", "Memory", "/memory", ["/brain"]),
];
`;
const guide = (id: string, extra: object = {}) => ({
  id,
  line: "A line.",
  moves: ["Do this."],
  questions: [{}, {}, {}],
  ...extra,
});
const ALL = [guide("chat"), guide("memory"), guide("group-home"), guide("group-brain")];

describe("guide check", () => {
  it("reads tabs and groups from the rail source", () => {
    expect(tabIds(RAIL)).toEqual(["chat", "memory"]);
    expect(groupIds(RAIL)).toEqual(["home", "brain"]);
  });

  it("passes when every tab and heading has a guide", () => {
    expect(checkGuides({ railSource: RAIL, guides: ALL })).toEqual({ ok: true, reasons: [] });
  });

  it("fails for a test tab with no guide", () => {
    const rail = RAIL.replace("];", '  item("work", "test-tab", "Test", "/test"),\n];');
    const result = checkGuides({ railSource: rail, guides: ALL });
    expect(result.ok).toBe(false);
    expect(result.reasons.join()).toContain('"test-tab" has no guide record');
  });

  it("fails for a heading with no guide, an empty line or no pro move", () => {
    const result = checkGuides({
      railSource: RAIL,
      guides: [guide("chat", { line: " " }), guide("memory", { moves: [] }), guide("group-home")],
    });
    expect(result.reasons).toEqual([
      'Guide "chat" has no line',
      'Guide "memory" needs 1 to 3 pro moves (has 0)',
      '"group-brain" has no guide record in apps/web/src/teach/guides.ts',
    ]);
  });

  it("lets a heading explain its term instead of giving a pro move", () => {
    const heading = guide("group-brain", { moves: [], about: "What AIOS means." });
    const guides = [...ALL.slice(0, 3), heading];
    expect(checkGuides({ railSource: RAIL, guides }).ok).toBe(true);
    const tab = guide("memory", { moves: [], about: "What memory means." });
    expect(checkGuides({ railSource: RAIL, guides: [ALL[0]!, tab, ...ALL.slice(2)] }).ok).toBe(
      false,
    );
  });

  it("fails for a main tab with fewer than 3 Help questions", () => {
    const few = guide("memory", { questions: [{}, {}] });
    const result = checkGuides({ railSource: RAIL, guides: [ALL[0]!, few, ...ALL.slice(2)] });
    expect(result.reasons).toEqual(['Guide "memory" needs 3 or more Help questions (has 2)']);
    const none = guide("memory", { questions: undefined });
    expect(checkGuides({ railSource: RAIL, guides: [ALL[0]!, none, ...ALL.slice(2)] }).ok).toBe(
      false,
    );
  });

  it("fails for a main tab with no pro move", () => {
    const bare = guide("memory", { moves: [] });
    const result = checkGuides({ railSource: RAIL, guides: [ALL[0]!, bare, ...ALL.slice(2)] });
    expect(result.ok).toBe(false);
    expect(result.reasons.join()).toContain('"memory" needs 1 to 3 pro moves');
  });

  it("does not ask a group heading for Help questions", () => {
    const heading = guide("group-brain", { questions: undefined });
    expect(checkGuides({ railSource: RAIL, guides: [...ALL.slice(0, 3), heading] }).ok).toBe(true);
  });

  it("fails for a guide added since origin/main with no introducedIn and news", () => {
    const baseIds = ["chat", "memory", "group-home", "group-brain"];
    const added = [...ALL, guide("group-extra")];
    const result = checkGuides({ railSource: RAIL, guides: added, baseIds });
    expect(result.reasons).toEqual([
      'New guide "group-extra" needs introducedIn and news, so the update spotlight shows it',
    ]);
    const news = { title: "T", line: "L", picture: [] };
    const full = [...ALL, guide("group-extra", { introducedIn: "1.2.0", news })];
    expect(checkGuides({ railSource: RAIL, guides: full, baseIds }).ok).toBe(true);
    // An old guide needs neither, and no base list skips the rule.
    expect(checkGuides({ railSource: RAIL, guides: ALL, baseIds }).ok).toBe(true);
    expect(checkGuides({ railSource: RAIL, guides: added }).ok).toBe(true);
  });

  it("reads guide ids from one-line and multi-line calls", () => {
    expect(guideIds('  guide("a", 1),\n  guide(\n    "b-c",\n    2),')).toEqual(["a", "b-c"]);
  });

  it("fails when the rail source cannot be read", () => {
    expect(checkGuides({ railSource: "", guides: ALL }).ok).toBe(false);
  });

  it("passes for the real rail and the real guides", async () => {
    const railSource = NodeFS.readFileSync(
      new URL("../apps/web/src/components/twoState/railItems.ts", import.meta.url),
      "utf8",
    );
    const { GUIDES } = await import("../apps/web/src/teach/guides.ts");
    expect(checkGuides({ railSource, guides: GUIDES })).toEqual({ ok: true, reasons: [] });
  });
});
