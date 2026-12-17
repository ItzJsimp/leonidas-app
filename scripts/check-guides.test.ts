// @effect-diagnostics nodeBuiltinImport:off - Tests exercise the dependency-free guide check.
import * as NodeFS from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { checkGuides, groupIds, tabIds } from "./check-guides.ts";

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
