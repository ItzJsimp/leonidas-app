// The page one overlay window shows: the frozen frame, the pick box, drawn marks, a toolbar and a magnifier.
export type SnipOverlayPageInput = {
  readonly displayId: number;
  /** File name of the frozen frame, next to the page. */
  readonly frameFile: string;
  /** Physical pixel origin of this display in the desktop space. */
  readonly originX: number;
  readonly originY: number;
  readonly scaleFactor: number;
};

const TOOLBAR = [
  ["area", "Area", "Drag an area, or click for the whole screen"],
  ["window", "Window", "Click a window (Space)"],
  ["screen", "Screen", "Take this whole screen"],
  ["arrow", "Arrow", "Drag to draw an arrow"],
  ["box", "Box", "Drag to draw a box"],
  ["blur", "Blur", "Drag to hide private details"],
  ["undo", "Undo", "Remove the last mark (Ctrl+Z or Cmd+Z)"],
]
  .map(
    ([id, label, title]) =>
      `<button type="button" data-command="${id}" title="${title}">${label}</button>`,
  )
  .join("");

export function renderSnipOverlayPage(input: SnipOverlayPageInput): string {
  const config = JSON.stringify({
    displayId: input.displayId,
    originX: input.originX,
    originY: input.originY,
    scale: input.scaleFactor,
  });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Snip</title>
<style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #000; cursor: crosshair; user-select: none; font: 12px system-ui, sans-serif; }
#frame { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
#dim { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.35); pointer-events: none; }
#box { position: fixed; display: none; box-sizing: border-box; border: 2px solid #4da3ff; box-shadow: 0 0 0 100vmax rgba(0, 0, 0, 0.35); pointer-events: none; }
#label { position: fixed; display: none; padding: 2px 8px; border-radius: 4px; background: #1b6fd1; color: #fff; pointer-events: none; white-space: nowrap; }
#hint { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); padding: 6px 12px; border-radius: 6px; background: rgba(0, 0, 0, 0.7); color: #fff; pointer-events: none; }
#marks { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.blur { position: fixed; backdrop-filter: blur(10px); pointer-events: none; }
#bar { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 4px; padding: 6px; border-radius: 10px; background: rgba(20, 20, 20, 0.92); cursor: default; z-index: 2; }
#bar button { border: 0; border-radius: 6px; padding: 6px 12px; background: transparent; color: #fff; font: inherit; cursor: pointer; }
#bar button:hover { background: rgba(255, 255, 255, 0.14); }
#bar button[aria-pressed="true"] { background: #1b6fd1; }
#loupe { position: fixed; display: none; pointer-events: none; text-align: center; z-index: 1; }
#loupe canvas { display: block; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 2px 12px rgba(0, 0, 0, 0.6); background: #000; }
#loupe span { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 4px; background: rgba(0, 0, 0, 0.75); color: #fff; }
</style>
</head>
<body>
<img id="frame" alt="" src="${input.frameFile}">
<div id="dim"></div>
<div id="box"></div>
<div id="blurs"></div>
<svg id="marks"></svg>
<div id="label"></div>
<div id="bar" role="toolbar" aria-label="Snip tools">${TOOLBAR}</div>
<div id="loupe" aria-hidden="true"><canvas></canvas><span></span></div>
<div id="hint">Click for the whole screen, or drag an area. Space picks a window. Esc cancels.</div>
<script>
(() => {
  const config = ${config};
  const bridge = window.snipOverlay;
  const box = document.getElementById("box");
  const dim = document.getElementById("dim");
  const label = document.getElementById("label");
  const toLocal = (rect) => ({
    x: (rect.x - config.originX) / config.scale,
    y: (rect.y - config.originY) / config.scale,
    width: rect.width / config.scale,
    height: rect.height / config.scale,
  });
  const frame = document.getElementById("frame");
  const bar = document.getElementById("bar");
  const loupe = document.getElementById("loupe");
  const lens = loupe.querySelector("canvas");
  const context = lens.getContext("2d");
  const marks = document.getElementById("marks");
  const blurs = document.getElementById("blurs");
  const LOUPE_PIXELS = 15;
  let loupeSize = 150;
  let pointer;

  const drawLoupe = () => {
    if (!pointer || bar.contains(pointer.target) || !frame.naturalWidth) {
      loupe.style.display = "none";
      return;
    }
    const x = Math.floor(pointer.clientX * frame.naturalWidth / window.innerWidth);
    const y = Math.floor(pointer.clientY * frame.naturalHeight / window.innerHeight);
    const size = Math.round(loupeSize * window.devicePixelRatio);
    if (lens.width !== size) {
      lens.width = lens.height = size;
      lens.style.width = lens.style.height = loupeSize + "px";
    }
    const cell = size / LOUPE_PIXELS;
    const half = (LOUPE_PIXELS - 1) / 2;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, size, size);
    context.drawImage(frame, x - half, y - half, LOUPE_PIXELS, LOUPE_PIXELS, 0, 0, size, size);
    context.fillStyle = "rgba(77, 163, 255, 0.45)";
    context.fillRect(half * cell, 0, cell, half * cell);
    context.fillRect(half * cell, (half + 1) * cell, cell, half * cell);
    context.fillRect(0, half * cell, half * cell, cell);
    context.fillRect((half + 1) * cell, half * cell, half * cell, cell);
    context.strokeStyle = "#fff";
    context.strokeRect(half * cell, half * cell, cell, cell);
    loupe.querySelector("span").textContent = (config.originX + x) + ", " + (config.originY + y);
    loupe.style.display = "block";
    const gap = 20;
    const width = loupe.offsetWidth;
    const height = loupe.offsetHeight;
    const left = pointer.clientX + gap + width > window.innerWidth ? pointer.clientX - gap - width : pointer.clientX + gap;
    const top = pointer.clientY + gap + height > window.innerHeight ? pointer.clientY - gap - height : pointer.clientY + gap;
    loupe.style.left = left + "px";
    loupe.style.top = top + "px";
  };

  const svg = (name, attributes) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const key in attributes) node.setAttribute(key, attributes[key]);
    marks.appendChild(node);
  };
  const drawShapes = (shapes) => {
    marks.textContent = "";
    blurs.textContent = "";
    for (const shape of shapes) {
      const a = toLocal({ x: shape.from.x, y: shape.from.y, width: 0, height: 0 });
      const b = toLocal({ x: shape.to.x, y: shape.to.y, width: 0, height: 0 });
      const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
      const stroke = { stroke: "#ff3b3b", "stroke-width": 3, fill: "none" };
      if (shape.kind === "box") svg("rect", { ...rect, ...stroke });
      else if (shape.kind === "blur") {
        const node = document.createElement("div");
        node.className = "blur";
        Object.assign(node.style, { left: rect.x + "px", top: rect.y + "px", width: rect.width + "px", height: rect.height + "px" });
        blurs.appendChild(node);
      } else {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const corner = (turn) => (b.x - 15 * Math.cos(angle + turn)) + "," + (b.y - 15 * Math.sin(angle + turn));
        svg("line", { x1: a.x, y1: a.y, x2: b.x - 9 * Math.cos(angle), y2: b.y - 9 * Math.sin(angle), ...stroke });
        svg("polygon", { points: b.x + "," + b.y + " " + corner(Math.PI / 7) + " " + corner(-Math.PI / 7), fill: "#ff3b3b" });
      }
    }
  };

  const send = (type, event, command) => bridge.send({
    type,
    command,
    displayId: config.displayId,
    x: event ? event.clientX : 0,
    y: event ? event.clientY : 0,
  });
  document.addEventListener("mousemove", (event) => { pointer = event; drawLoupe(); send("move", event); });
  document.documentElement.addEventListener("mouseleave", () => { pointer = undefined; drawLoupe(); });
  document.addEventListener("wheel", (event) => {
    loupeSize = Math.min(250, Math.max(100, loupeSize - Math.sign(event.deltaY) * 25));
    drawLoupe();
  });
  bar.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) send("command", event, button.dataset.command);
  });
  document.addEventListener("mousedown", (event) => {
    if (event.button !== 0 || bar.contains(event.target)) return;
    document.getElementById("hint").style.display = "none";
    send("down", event);
  });
  document.addEventListener("mouseup", (event) => { if (event.button === 0) send("up", event); });
  document.addEventListener("contextmenu", (event) => { event.preventDefault(); send("cancel"); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") send("cancel"); });
  bridge.onView((view) => {
    for (const button of bar.querySelectorAll("button")) {
      if (button.dataset.command !== "screen" && button.dataset.command !== "undo") {
        button.setAttribute("aria-pressed", String(button.dataset.command === view.tool));
      }
    }
    drawShapes(view.shapes);
    const rect = view.selection || view.highlight;
    if (!rect) {
      box.style.display = "none";
      label.style.display = "none";
      dim.style.display = "block";
      return;
    }
    const local = toLocal(rect);
    dim.style.display = "none";
    box.style.display = "block";
    box.style.left = local.x + "px";
    box.style.top = local.y + "px";
    box.style.width = local.width + "px";
    box.style.height = local.height + "px";
    const text = view.selection
      ? Math.round(rect.width) + " x " + Math.round(rect.height)
      : (view.label || "");
    label.textContent = text;
    label.style.display = text ? "block" : "none";
    label.style.left = Math.max(0, local.x) + "px";
    label.style.top = Math.max(0, local.y - 24) + "px";
  });
})();
</script>
</body>
</html>
`;
}
