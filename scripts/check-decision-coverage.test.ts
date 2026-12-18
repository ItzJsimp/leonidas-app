import { describe, expect, it } from "vite-plus/test";
import { gateText, synthesisBullets, uncovered } from "./check-decision-coverage.ts";

const LOG = [
  "## Rounds",
  "- **Ignored:** not in synthesis",
  "## Synthesis",
  "**Settled design**",
  "- **Where:** inside Leonidas.",
  "- **Brakes:** three of them.",
  "## Build items",
  "- **Late:** no",
].join("\n");

describe("decision coverage (Q5)", () => {
  it("reads only the Synthesis bullets", () => {
    expect(synthesisBullets(LOG).map((b) => b.label)).toEqual(["Where", "Brakes"]);
  });
  it("lists bullets that no gate mentions", () => {
    const card = "# c\n## Done when\n- [ ] the brakes test passes\n## Notes\nwhere";
    expect(uncovered(synthesisBullets(LOG), [gateText(card)])).toEqual(["Where"]);
  });
});
