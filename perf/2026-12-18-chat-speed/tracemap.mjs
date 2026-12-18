// Map forced Layout / UpdateLayoutTree events in a Chrome trace to original source frames.
//   node tracemap.mjs <trace.json> [--root C:/lcw/chat-speed]
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const argv = process.argv.slice(2);
const root = argv.includes("--root") ? argv[argv.indexOf("--root") + 1] : "C:/lcw/chat-speed";
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    NodePath.join(
      root,
      "node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
    ),
  ).href
);
const d = JSON.parse(NodeFS.readFileSync(argv[0], "utf8"));
const ev = d.traceEvents ?? d;
const maps = new Map();
const map = (f) => {
  const file = NodePath.basename((f.url || "").split("?")[0]);
  if (!maps.has(file)) {
    const p = NodePath.join(
      argv.includes("--dist")
        ? argv[argv.indexOf("--dist") + 1]
        : NodePath.join(root, "apps/web/dist"),
      "assets",
      file + ".map",
    );
    maps.set(file, NodeFS.existsSync(p) ? new TraceMap(NodeFS.readFileSync(p, "utf8")) : null);
  }
  const m = maps.get(file);
  if (!m) return `${f.functionName || "(anon)"}@${file}`;
  const o = originalPositionFor(m, { line: f.lineNumber, column: Math.max(0, f.columnNumber - 1) });
  const src = (o.source || file)
    .replace(/^.*?(apps\/web\/src\/|src\/|packages\/)/, "")
    .replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:");
  return `${o.name || f.functionName || "(anon)"}@${src}:${o.line}`;
};
const count = new Map();
for (const e of ev)
  if (e.name === "Layout")
    count.set(`${e.pid}:${e.tid}`, (count.get(`${e.pid}:${e.tid}`) ?? 0) + 1);
const main = [...count].sort((a, b) => b[1] - a[1])[0][0];
for (const name of ["UpdateLayoutTree", "Layout"]) {
  const agg = new Map();
  for (const e of ev) {
    if (e.name !== name || `${e.pid}:${e.tid}` !== main || e.ph !== "X") continue;
    const st = e.args?.beginData?.stackTrace ?? [];
    const key = st.slice(0, 4).map(map).join(" < ") || "(frame lifecycle)";
    const a = agg.get(key) ?? { ms: 0, n: 0, max: 0, els: 0 };
    a.ms += e.dur / 1000;
    a.n++;
    a.max = Math.max(a.max, e.dur / 1000);
    a.els += e.args?.elementCount ?? e.args?.beginData?.dirtyObjects ?? 0;
    agg.set(key, a);
  }
  console.log(`\n== ${name}`);
  [...agg]
    .sort((a, b) => b[1].ms - a[1].ms)
    .slice(0, 14)
    .forEach(([k, a]) =>
      console.log(
        `${a.ms.toFixed(1).padStart(7)} ms ${String(a.n).padStart(3)}x max ${a.max.toFixed(1).padStart(5)} els ${String(a.els).padStart(6)}  ${k}`,
      ),
    );
}
