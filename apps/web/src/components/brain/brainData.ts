import type { AiosFolderItem, AiosNoteFolder } from "@t3tools/contracts";

import { areaLabel } from "../twoState/areaRows";
import type { BrainGraphData, BrainLink, BrainNode } from "./brainTypes";

/** More dots than this on one ring touch each other, so the map shows the newest notes. */
const NOTES_PER_FOLDER = 120;

const localDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

/** The map of one AIOS: the root, a hub for each folder with notes, and its newest notes. */
export function buildBrainGraph(
  lists: ReadonlyArray<{
    readonly folder: AiosNoteFolder;
    readonly items: ReadonlyArray<AiosFolderItem>;
  }>,
): BrainGraphData {
  const nodes: BrainNode[] = [
    { id: "root", kind: "root", label: "Your AIOS", area: "root", path: "" },
  ];
  const links: BrainLink[] = [];
  for (const { folder, items } of lists) {
    if (items.length === 0) continue;
    nodes.push({ id: folder, kind: "area", label: areaLabel(folder), area: folder, path: folder });
    links.push({ s: "root", t: folder });
    const dated = items.map((item) => ({ item, day: item.date ?? localDay(item.changedAt) }));
    // The server orders by file time, which can differ from the day a note names.
    dated.sort((a, b) => b.day.localeCompare(a.day));
    for (const { item, day } of dated.slice(0, NOTES_PER_FOLDER)) {
      nodes.push({
        id: item.path,
        kind: "note",
        label: item.title,
        area: folder,
        path: item.path,
        note: item.summary,
        changed: day,
      });
      links.push({ s: folder, t: item.path });
    }
  }
  return { nodes, links };
}
