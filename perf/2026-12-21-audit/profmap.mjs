// Aggregate a .cpuprofile by original source line (self time and inclusive component time).
//   node profmap.mjs <web dist dir> <file.cpuprofile> [top]
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const [dist, file, topN = "18"] = process.argv.slice(2);
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    NodePath.resolve(
      "../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
    ),
  ).href
);
const maps = new Map();
const tm = (f) => {
  if (!maps.has(f)) {
    const p = NodePath.join(dist, "assets", `${f}.map`);
    maps.set(f, NodeFS.existsSync(p) ? new TraceMap(NodeFS.readFileSync(p, "utf8")) : null);
  }
  return maps.get(f);
};
const prof = JSON.parse(NodeFS.readFileSync(file, "utf8"));
const byId = new Map(prof.nodes.map((n) => [n.id, n]));
const self = new Map();
prof.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (prof.timeDeltas[i] ?? 0)));
const total = [...self.values()].reduce((a, b) => a + b, 0);
const agg = new Map();
for (const [id, us] of self) {
  const cf = byId.get(id).callFrame;
  let key = cf.functionName || "(anon)";
  const f = cf.url.split("/").pop();
  const m = f && cf.url.includes("/assets/") ? tm(f) : null;
  if (m) {
    const o = originalPositionFor(m, { line: cf.lineNumber + 1, column: cf.columnNumber });
    if (o.source)
      key = `${o.source.replace(/^.*?(apps\/web\/src\/|packages\/)/, "$1").replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:")}:${o.line} ${o.name ?? cf.functionName}`;
  } else if (cf.url) key = `${f}:${cf.lineNumber + 1} ${key}`;
  agg.set(key, (agg.get(key) ?? 0) + us);
}
console.log(`total sampled ${(total / 1000).toFixed(0)} ms`);
for (const [k, us] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, Number(topN)))
  console.log(`${(us / 1000).toFixed(0).padStart(6)} ms  ${k}`);
