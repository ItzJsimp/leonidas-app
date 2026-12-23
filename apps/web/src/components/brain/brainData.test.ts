import { describe, expect, it } from "vite-plus/test";

import { buildBrainGraph } from "./brainData";
import { layoutNodes } from "./brainLayout";
import type { BrainViewMode } from "./brainTypes";

const item = (path: string, date: string | null = "2026-12-20") => ({
  path,
  title: path,
  summary: "s",
  date,
  changedAt: Date.UTC(2026, 11, 1, 12),
});

describe("buildBrainGraph", () => {
  it("maps only the notes it gets, newest first, with a hub for each folder that has some", () => {
    const graph = buildBrainGraph([
      { folder: "decisions", items: [item("decisions/b.md", null), item("decisions/a.md")] },
      { folder: "wiki", items: [] },
    ]);
    expect(graph.nodes.map((node) => node.id)).toEqual([
      "root",
      "decisions",
      "decisions/a.md",
      "decisions/b.md",
    ]);
    // A note without a date uses the day its file changed.
    expect(graph.nodes[3]?.changed).toBe("2026-12-01");
    expect(graph.links).toHaveLength(3);
  });

  it("keeps the newest notes of a big folder", () => {
    const items = Array.from({ length: 300 }, (_, i) => item(`logs/${i}.md`));
    const graph = buildBrainGraph([{ folder: "logs", items }]);
    expect(graph.nodes.filter((node) => node.kind === "note")).toHaveLength(120);
    expect(graph.nodes.at(-1)?.id).toBe("logs/119.md");
  });
});

describe("layoutNodes", () => {
  it("places every note inside a phone and a desktop box, in every view", () => {
    const folders = (["decisions", "wiki", "logs"] as const).map((folder) => ({
      folder,
      items: Array.from({ length: 120 }, (_, i) =>
        item(
          `${folder}/${i}.md`,
          new Date(Date.UTC(2026, 11, 20 - i * 3)).toISOString().slice(0, 10),
        ),
      ),
    }));
    const graph = buildBrainGraph(folders);
    const boxes: ReadonlyArray<[number, number]> = [
      [358, 420],
      [1200, 700],
    ];
    for (const view of ["rings", "areas", "timeline", "orbit"] as const satisfies BrainViewMode[]) {
      for (const [w, h] of boxes) {
        const { pos } = layoutNodes(view, graph, w, h, 1);
        for (const node of graph.nodes) {
          const at = pos[node.id];
          // The timeline shows notes only.
          if (!at) {
            expect(view === "timeline" && node.kind !== "note", `${view} ${node.id}`).toBe(true);
            continue;
          }
          expect(at.x >= 0 && at.x <= w && at.y >= 0 && at.y <= h, `${view} ${node.id}`).toBe(true);
        }
      }
    }
  });
});
