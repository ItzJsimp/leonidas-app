import type { AiosNoteFolder } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { BrainIcon, CheckIcon, CopyIcon, SearchIcon, XIcon } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

import { observeResize } from "../../lib/observeResize";
import { useEnvironmentQuery } from "../../state/query";
import { aiosFolderListQuery } from "../../state/taskBoard";
import { areaLabel } from "../twoState/areaRows";
import { WindowEmpty, WindowError, WindowLoading } from "../twoState/RailWindow";
import { useActiveAiosWorkspace } from "../workspace/useActiveAiosWorkspace";
import { buildBrainGraph } from "./brainData";
import { graphAreas, layoutNodes } from "./brainLayout";
import type { BrainGraphData, BrainNode, BrainViewMode, NodePosition } from "./brainTypes";

const FOLDER_COLORS: Record<AiosNoteFolder, string> = {
  decisions: "var(--series-1)",
  logs: "var(--muted-foreground)",
  wiki: "var(--series-2)",
};

const VIEW_MODES: readonly BrainViewMode[] = ["rings", "areas", "timeline", "orbit"];

const VIEW_HELP: Record<BrainViewMode, { title: string; help: string }> = {
  rings: { title: "Rings", help: "One ring for each folder. The newest note is at the top." },
  areas: { title: "Groups", help: "One group for each folder." },
  timeline: { title: "Timeline", help: "When each note was written. The newest is on the right." },
  orbit: { title: "Orbit", help: "All your notes on a slowly turning globe." },
};

export interface BrainVisualizerProps {
  className?: string;
  onOpenFile?: (path: string) => void;
}

/** Canvas cannot read var(); resolve each color once from the element's styles. */
function resolveColor(style: CSSStyleDeclaration, value: string): string {
  const name = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return (name && style.getPropertyValue(name).trim()) || style.color;
}

/** The notes of one folder in the active AIOS. The Memory tabs share this read. */
function useNotes(folder: AiosNoteFolder) {
  const { environmentId, scope, scopeReady } = useActiveAiosWorkspace();
  return useEnvironmentQuery(
    environmentId && scopeReady
      ? aiosFolderListQuery({ environmentId, input: { ...scope, folder } })
      : null,
  );
}

/** @public Loaded by name through MemoryWindow's lazy module import. */
export function BrainVisualizer({ className = "", onOpenFile }: BrainVisualizerProps) {
  const decisions = useNotes("decisions");
  const logs = useNotes("logs");
  const wiki = useNotes("wiki");
  const reads = [decisions, wiki, logs];
  const failed = reads.filter((read) => read.data === null && read.error !== null);
  const isLoading = reads.some((read) => read.data === null && read.error === null);
  const graph = buildBrainGraph(
    [decisions.data, wiki.data, logs.data].flatMap((list) => (list ? [list] : [])),
  );
  if (isLoading) return <WindowLoading label="Reading your notes" />;
  if (failed.length > 0) {
    return (
      <WindowError
        message="The map did not load."
        onRetry={() => failed.forEach((read) => read.refresh())}
      />
    );
  }
  if (graph.nodes.length === 1) {
    return (
      <WindowEmpty
        icon={BrainIcon}
        title="No notes to map yet"
        line="Each decision, log and wiki page Leonidas saves shows here as a dot. Save the first one from a chat."
        action={{ label: "Start on the Overview tab", to: "/memory" }}
      />
    );
  }

  return (
    <BrainMap graphData={graph} className={className} {...(onOpenFile ? { onOpenFile } : {})} />
  );
}

/** The drawn map: toolbar, canvas and the card of the picked dot. */
function BrainMap({
  graphData,
  className,
  onOpenFile,
}: BrainVisualizerProps & { readonly graphData: BrainGraphData }) {
  const areas = graphAreas(graphData.nodes);
  const noteCount = graphData.nodes.length - areas.length - 1;
  const [currentView, setCurrentView] = useState<BrainViewMode>("rings");
  const [selectedArea, setSelectedArea] = useState<BrainNode["area"] | "all">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedNode, setSelectedNode] = useState<BrainNode | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<boolean>(false);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const hoverRef = useRef<string | null>(null);
  const drawRef = useRef<(() => void) | null>(null);
  const lastPosRef = useRef<Record<string, NodePosition>>({});
  const angleRef = useRef<number>(0);

  // Track the canvas box (not the toolbar) so drawing and clicks share one coordinate space.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    return observeResize(wrap, () => {
      setSize({ w: wrap.clientWidth, h: wrap.clientHeight });
    });
  }, []);

  // Draw. Static views paint once per change; only Orbit animates.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || size.w === 0 || size.h === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);

    const style = getComputedStyle(wrap);
    const areaColors: Record<string, string> = {};
    for (const [area, value] of Object.entries(FOLDER_COLORS)) {
      areaColors[area] = resolveColor(style, value);
    }
    const foreground = style.color;
    const surface = style.backgroundColor;
    const accent = resolveColor(style, "var(--ring)");

    const nodeById = new Map(graphData.nodes.map((n) => [n.id, n]));
    const neighbors = new Map<string, Set<string>>();
    for (const link of graphData.links) {
      (neighbors.get(link.s) ?? neighbors.set(link.s, new Set()).get(link.s)!).add(link.t);
      (neighbors.get(link.t) ?? neighbors.set(link.t, new Set()).get(link.t)!).add(link.s);
    }

    const query = searchQuery.trim().toLowerCase();
    const matchIds = new Set<string>();
    if (query) {
      for (const n of graphData.nodes) {
        if (n.label.toLowerCase().includes(query) || n.path.toLowerCase().includes(query)) {
          matchIds.add(n.id);
        }
      }
    }
    const isVisible = (n: BrainNode): boolean => {
      if (selectedArea !== "all" && n.area !== selectedArea && n.id !== "root") return false;
      return !query || matchIds.has(n.id);
    };
    const filtered = selectedArea !== "all" || query !== "";

    const draw = () => {
      const { w, h } = size;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const { pos, guides } = layoutNodes(currentView, graphData, w, h, angleRef.current);
      lastPosRef.current = pos;

      const focusId = hoverRef.current ?? selectedNode?.id ?? null;
      const focusNeighbors = focusId ? (neighbors.get(focusId) ?? new Set<string>()) : null;

      // Lane and ring names
      ctx.fillStyle = foreground;
      ctx.globalAlpha = 0.45;
      ctx.font = "11px sans-serif";
      ctx.textBaseline = "middle";
      for (const guide of guides) {
        ctx.textAlign = guide.align;
        ctx.fillText(guide.text, guide.x, guide.y);
      }
      ctx.globalAlpha = 1;

      // Links in three batches: quiet, dimmed by the filter, and highlighted
      const quiet = new Path2D();
      const dimmed = new Path2D();
      const lit = new Path2D();
      for (const link of graphData.links) {
        const p1 = pos[link.s];
        const p2 = pos[link.t];
        if (!p1 || !p2) continue;
        const nodeS = nodeById.get(link.s);
        const nodeT = nodeById.get(link.t);
        const isFocusLink = focusId !== null && (link.s === focusId || link.t === focusId);
        const target = isFocusLink
          ? lit
          : filtered && !(nodeS && isVisible(nodeS)) && !(nodeT && isVisible(nodeT))
            ? dimmed
            : quiet;
        target.moveTo(p1.x, p1.y);
        target.lineTo(p2.x, p2.y);
      }
      ctx.fillStyle = foreground;
      ctx.strokeStyle = foreground;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.09;
      ctx.stroke(quiet);
      ctx.globalAlpha = 0.025;
      ctx.stroke(dimmed);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.85;
      ctx.stroke(lit);
      ctx.globalAlpha = 1;

      // Nodes, far to near in Orbit
      const drawOrder =
        currentView === "orbit"
          ? graphData.nodes.toSorted((a, b) => (pos[a.id]?.z ?? 1) - (pos[b.id]?.z ?? 1))
          : graphData.nodes;
      const labelled: Array<{ node: BrainNode; x: number; y: number; r: number }> = [];
      for (const node of drawOrder) {
        const p = pos[node.id];
        if (!p) continue;
        const scale = p.z ?? 1;
        const baseRadius = node.id === "root" ? 9 : node.kind === "area" ? 7 : 3.6;
        const r = Math.max(1.5, baseRadius * scale);
        const visible = isVisible(node);
        const inFocus =
          focusId === null || node.id === focusId || (focusNeighbors?.has(node.id) ?? false);
        ctx.globalAlpha = !visible ? 0.12 : inFocus ? 1 : 0.35;
        ctx.fillStyle = node.id === "root" ? foreground : (areaColors[node.area] ?? foreground);
        ctx.beginPath();
        if (node.id === "root") {
          for (let i = 0; i < 6; i += 1) {
            const a = (i * Math.PI) / 3;
            const px = p.x + r * Math.cos(a);
            const py = p.y + r * Math.sin(a);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        } else {
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        }
        ctx.fill();

        if (node.id === focusId || node.id === selectedNode?.id) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
          ctx.stroke();
        }

        const showLabel =
          (node.kind === "area" && visible) ||
          node.id === focusId ||
          node.id === selectedNode?.id ||
          (focusNeighbors !== null && focusNeighbors.size <= 24 && focusNeighbors.has(node.id)) ||
          (query !== "" && matchIds.size <= 30 && matchIds.has(node.id));
        if (showLabel) labelled.push({ node, x: p.x, y: p.y, r });
      }

      // Labels last so no dot hides them; a halo keeps them readable
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round";
      for (const { node, x, y, r } of labelled) {
        ctx.font = node.kind !== "note" ? "600 12px sans-serif" : "11px sans-serif";
        ctx.lineWidth = 4;
        ctx.strokeStyle = surface;
        ctx.strokeText(node.label, x, y + r + 14);
        ctx.fillStyle = foreground;
        ctx.fillText(node.label, x, y + r + 14);
      }
    };

    drawRef.current = draw;
    draw();

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let lastTick = 0;
    if (currentView === "orbit" && !reduceMotion) {
      const tick = (now: number) => {
        angleRef.current += Math.min(now - lastTick, 50) * 0.00008;
        lastTick = now;
        draw();
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame((now) => {
        lastTick = now;
        frame = requestAnimationFrame(tick);
      });
    }

    return () => {
      cancelAnimationFrame(frame);
      drawRef.current = null;
    };
  }, [currentView, graphData, searchQuery, selectedArea, selectedNode, size]);

  const hitTest = (e: React.MouseEvent<HTMLCanvasElement>): BrainNode | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best: BrainNode | null = null;
    let bestDistance = 22;
    for (const node of graphData.nodes) {
      const p = lastPosRef.current[node.id];
      if (!p) continue;
      const distance = Math.hypot(p.x - mx, p.y - my);
      if (distance < bestDistance) {
        best = node;
        bestDistance = distance;
      }
    }
    return best;
  };

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTest(e);
    if (canvasRef.current) canvasRef.current.style.cursor = hit ? "pointer" : "default";
    const id = hit?.id ?? null;
    if (id === hoverRef.current) return;
    hoverRef.current = id;
    if (currentView !== "orbit") drawRef.current?.();
  };

  const handleLeave = () => {
    if (hoverRef.current === null) return;
    hoverRef.current = null;
    if (currentView !== "orbit") drawRef.current?.();
  };

  const handleCopyPath = () => {
    if (!selectedNode) return;
    void navigator.clipboard.writeText(selectedNode.path);
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 1800);
  };

  return (
    <div
      className={`relative flex h-full min-h-[460px] w-full flex-col overflow-hidden rounded-lg border border-border bg-background select-none ${className}`}
    >
      {/* Top Toolbar */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card/60 px-3 py-2 backdrop-blur-md">
        <div className="flex items-center gap-1 rounded-md border border-border/50 bg-muted/60 p-0.5">
          {VIEW_MODES.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={currentView === v}
              onClick={() => setCurrentView(v)}
              className={`rounded px-2.5 py-1 text-xs pointer-coarse:py-2.5 font-semibold transition-[color,background-color,box-shadow] ${
                currentView === v
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {VIEW_HELP[v].title}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {(["all", ...areas] as const).map((area) => (
              <button
                key={area}
                type="button"
                aria-pressed={selectedArea === area}
                onClick={() => setSelectedArea(area)}
                className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs transition-colors pointer-coarse:py-2 ${
                  selectedArea === area
                    ? "border-foreground/40 bg-muted font-medium text-foreground"
                    : "border-border/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                {area === "all" || area === "root" ? null : (
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ backgroundColor: FOLDER_COLORS[area] }}
                  />
                )}
                {area === "all" ? "All" : areaLabel(area)}
              </button>
            ))}
          </div>

          <div className="relative">
            <SearchIcon className="absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find a note"
              aria-label="Find a note"
              className="w-28 rounded border border-border/60 bg-muted/60 py-1 pr-2 pl-7 text-xs text-foreground transition-colors focus:border-primary focus:outline-none sm:w-36"
            />
          </div>
        </div>
      </div>

      {/* Canvas box: its size drives drawing and click positions */}
      <div ref={wrapRef} className="relative min-h-0 flex-1">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`A map of ${noteCount} notes. The Decisions, Logs and Wiki tabs list the same notes.`}
          onClick={(e) => setSelectedNode(hitTest(e))}
          onMouseMove={handleMove}
          onMouseLeave={handleLeave}
          style={{ width: size.w, height: size.h }}
          className="absolute inset-0 block"
        />

        {/* Selected Node Inspection Card */}
        {selectedNode ? (
          <div className="absolute top-3 right-3 z-20 w-64 rounded-lg border border-border bg-card/95 p-3.5 shadow-2xl backdrop-blur-xl">
            <div className="mb-1.5 flex items-start justify-between gap-1">
              <span className="truncate text-sm font-semibold text-foreground">
                {selectedNode.label}
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelectedNode(null)}
                className="p-0.5 text-muted-foreground hover:text-foreground pointer-coarse:-m-2 pointer-coarse:p-3"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mb-2 text-xs text-muted-foreground">
              {selectedNode.kind === "note"
                ? `${areaLabel(selectedNode.area)} · ${selectedNode.changed ?? ""}`
                : selectedNode.kind === "area"
                  ? "Folder"
                  : "The folder that holds all your notes."}
            </div>

            {selectedNode.note ? (
              <div className="mb-3 line-clamp-3 text-xs leading-snug text-foreground/90">
                {selectedNode.note}
              </div>
            ) : null}

            {selectedNode.kind === "root" ? null : (
              <div className="flex items-center gap-1.5">
                <Link
                  to="/memory"
                  search={
                    {
                      tab: selectedNode.area,
                      file: selectedNode.kind === "note" ? selectedNode.path : undefined,
                    } as never
                  }
                  className="flex flex-1 items-center justify-center rounded bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 pointer-coarse:py-2.5"
                >
                  {selectedNode.kind === "note" ? "Read note" : "Show all"}
                </Link>
                {selectedNode.kind === "note" ? (
                  <button
                    type="button"
                    onClick={() => onOpenFile?.(selectedNode.path)}
                    className="flex flex-1 items-center justify-center rounded border border-border bg-muted px-2 py-1 text-xs font-semibold transition-colors hover:bg-muted/80 pointer-coarse:py-2.5"
                  >
                    Open file
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={copyFeedback ? "Path copied" : "Copy the file path"}
                  onClick={handleCopyPath}
                  className="rounded border border-border bg-muted p-1.5 text-foreground transition-colors hover:bg-muted/80 pointer-coarse:p-3"
                >
                  {copyFeedback ? (
                    <CheckIcon className="h-3 w-3" />
                  ) : (
                    <CopyIcon className="h-3 w-3" />
                  )}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* What am I looking at */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-sm rounded-lg border border-border/60 bg-card/85 px-3 py-2 text-xs shadow-lg backdrop-blur-md max-sm:right-3">
          <div className="font-semibold text-foreground">
            Your {noteCount === 1 ? "newest note" : `${noteCount} newest notes`}
          </div>
          <div className="mt-0.5 text-muted-foreground">
            {VIEW_HELP[currentView].help} Pick a dot to read it.
          </div>
        </div>
      </div>
    </div>
  );
}
