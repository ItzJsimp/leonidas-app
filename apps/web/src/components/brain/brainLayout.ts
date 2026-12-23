import { areaLabel } from "../twoState/areaRows";
import type { BrainGraphData, BrainNode, BrainViewMode, NodePosition } from "./brainTypes";

export interface LayoutGuide {
  text: string;
  x: number;
  y: number;
  align: "left" | "center";
}

export interface LayoutResult {
  pos: Record<string, NodePosition>;
  guides: LayoutGuide[];
}

const GOLDEN_ANGLE = 2.399963229728653;
/** More days than this and their names touch, so the timeline groups by month. */
const MAX_DAY_COLUMNS = 8;

/** The folders on the map, in the order the graph lists them. */
export function graphAreas(nodes: readonly BrainNode[]): ReadonlyArray<BrainNode["area"]> {
  return nodes.filter((node) => node.kind === "area").map((node) => node.area);
}

/** The angle of item `i` of `count`, clockwise from the top. */
const turn = (i: number, count: number) => (i / count) * Math.PI * 2 - Math.PI / 2;

/** One ring per folder, newest note at the top. The hubs sit close to the center. */
function ringLayout(nodes: readonly BrainNode[], w: number, h: number): LayoutResult {
  const cx = w / 2;
  const cy = h / 2;
  const reach = Math.min(cx, cy) - 36;
  const areas = graphAreas(nodes);
  const pos: Record<string, NodePosition> = { root: { x: cx, y: cy, z: 1 } };
  const guides: LayoutGuide[] = [];
  areas.forEach((area, ring) => {
    const hubAngle = turn(ring, areas.length);
    pos[area] = {
      x: cx + Math.cos(hubAngle) * reach * 0.32,
      y: cy + Math.sin(hubAngle) * reach * 0.32,
      z: 1,
    };
    const radius = reach * (0.52 + (0.44 * (ring + 1)) / areas.length);
    const notes = nodes.filter((node) => node.kind === "note" && node.area === area);
    notes.forEach((node, i) => {
      const angle = turn(i, notes.length);
      pos[node.id] = { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius, z: 1 };
    });
    guides.push({ text: areaLabel(area), x: cx, y: cy - radius - 10, align: "center" });
  });
  return { pos, guides };
}

/** One group per folder, spread around the center. */
function areaLayout(nodes: readonly BrainNode[], w: number, h: number): LayoutResult {
  const spacing = Math.min(w, h) * 0.0155;
  const areas = graphAreas(nodes);
  const pos: Record<string, NodePosition> = { root: { x: w / 2, y: h / 2, z: 1 } };
  areas.forEach((area, group) => {
    const at = turn(group, areas.length);
    const cx = w / 2 + Math.cos(at) * w * 0.27;
    const cy = h / 2 + Math.sin(at) * h * 0.27;
    pos[area] = { x: cx, y: cy, z: 1 };
    nodes
      .filter((node) => node.kind === "note" && node.area === area)
      .forEach((node, i) => {
        const radius = spacing * Math.sqrt(i + 1) + spacing;
        const angle = (i + 1) * GOLDEN_ANGLE;
        pos[node.id] = {
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
          z: 1,
        };
      });
  });
  return { pos, guides: [] };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 20" for a day key, "Dec 2026" for a month key. */
function columnLabel(key: string): string {
  const [year, month, day] = key.split("-");
  const name = MONTHS[Number(month) - 1];
  if (!name) return "No date";
  return day ? `${name} ${Number(day)}` : `${name} ${year}`;
}

/** One column per day or month, oldest left, newest right. Busy columns wrap into sub-columns. */
function timelineLayout(nodes: readonly BrainNode[], w: number, h: number): LayoutResult {
  const notes = nodes.filter((node) => node.kind === "note");
  const byDay = new Set(notes.map((node) => node.changed ?? "")).size <= MAX_DAY_COLUMNS;
  const columns = new Map<string, BrainNode[]>();
  for (const node of notes) {
    const key = (node.changed ?? "").slice(0, byDay ? 10 : 7);
    columns.set(key, [...(columns.get(key) ?? []), node]);
  }
  const side = 36;
  const top = 28;
  const bottom = 56;
  const dot = 9;
  const rows = Math.max(4, Math.floor((h - top - bottom) / dot));
  const keys = [...columns.keys()].toSorted();
  const slot = (w - side * 2) / Math.max(1, keys.length);
  const pos: Record<string, NodePosition> = {};
  const guides: LayoutGuide[] = [];
  // Every second name when a narrow window cannot hold them all.
  const every = Math.ceil(64 / Math.max(1, slot));
  keys.forEach((key, column) => {
    const list = columns.get(key)!;
    const wraps = Math.ceil(list.length / rows);
    const step = Math.min(dot, slot / (wraps + 1));
    const center = side + slot * (column + 0.5);
    const left = center - ((wraps - 1) * step) / 2;
    list.forEach((node, i) => {
      pos[node.id] = {
        x: left + Math.floor(i / rows) * step,
        y: h - bottom - (i % rows) * dot,
        z: 1,
      };
    });
    if ((keys.length - 1 - column) % every !== 0) return;
    guides.push({ text: columnLabel(key), x: center, y: h - bottom + 22, align: "center" });
    guides.push({ text: `${list.length}`, x: center, y: h - bottom + 38, align: "center" });
  });
  return { pos, guides };
}

function orbitLayout(
  nodes: readonly BrainNode[],
  w: number,
  h: number,
  angle: number,
): LayoutResult {
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) * 0.38;
  const distance = radius * 3.2;
  const tilt = 0.35;
  const pos: Record<string, NodePosition> = {};
  const others = nodes.filter((node) => node.id !== "root");
  others.forEach((node, i) => {
    const y = 1 - (2 * (i + 0.5)) / others.length;
    const ring = Math.sqrt(1 - y * y);
    const theta = i * GOLDEN_ANGLE + angle;
    const x3 = radius * ring * Math.cos(theta);
    const z3 = radius * ring * Math.sin(theta);
    const y3 = radius * y;
    const yTilted = y3 * Math.cos(tilt) - z3 * Math.sin(tilt);
    const zTilted = y3 * Math.sin(tilt) + z3 * Math.cos(tilt);
    const scale = distance / (distance + zTilted);
    pos[node.id] = { x: cx + x3 * scale, y: cy + yTilted * scale, z: scale };
  });
  pos.root = { x: cx, y: cy, z: 1.3 };
  return { pos, guides: [] };
}

export function layoutNodes(
  view: BrainViewMode,
  graph: BrainGraphData,
  w: number,
  h: number,
  angle: number,
): LayoutResult {
  switch (view) {
    case "rings":
      return ringLayout(graph.nodes, w, h);
    case "areas":
      return areaLayout(graph.nodes, w, h);
    case "timeline":
      return timelineLayout(graph.nodes, w, h);
    case "orbit":
      return orbitLayout(graph.nodes, w, h, angle);
  }
}
