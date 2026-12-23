import type { AiosNoteFolder } from "@t3tools/contracts";

export interface BrainNode {
  id: string;
  kind: "root" | "area" | "note";
  label: string;
  /** The folder the node belongs to. */
  area: AiosNoteFolder | "root";
  /** AIOS-relative. Empty for the root. */
  path: string;
  note?: string;
  /** The day of the note, `2026-12-20`. */
  changed?: string;
}

export interface BrainLink {
  s: string;
  t: string;
}

export interface BrainGraphData {
  nodes: BrainNode[];
  links: BrainLink[];
}

export type BrainViewMode = "rings" | "areas" | "timeline" | "orbit";

export interface NodePosition {
  x: number;
  y: number;
  z?: number;
}
