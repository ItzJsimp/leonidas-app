// Who calls a function: self time of <name> grouped by its caller chain (mapped). node callers.mjs <profile> <fnName> [--dist d] [--depth 3]
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const argv = process.argv.slice(2);
const flag = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const root = "C:/lcw/chat-speed";
const dist = flag("--dist", NodePath.join(root, "apps/web/dist"));
const depth = Number(flag("--depth", "3"));
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    NodePath.join(
      root,
      "node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
    ),
  ).href
);
const prof = JSON.parse(NodeFS.readFileSync(argv[0], "utf8"));
const target = argv[1];
const maps = new Map();
const label = (cf) => {
  const file = NodePath.basename((cf.url || "").split("?")[0]);
  if (file.endsWith(".js")) {
    if (!maps.has(file)) {
      const p = NodePath.join(dist, "assets", file + ".map");
      maps.set(file, NodeFS.existsSync(p) ? new TraceMap(NodeFS.readFileSync(p, "utf8")) : null);
    }
    const m = maps.get(file);
    if (m && cf.lineNumber >= 0) {
      const o = originalPositionFor(m, { line: cf.lineNumber + 1, column: cf.columnNumber });
      if (o.source)
        return `${o.name || cf.functionName || "(anon)"}@${o.source.replace(/^.*?(apps\/web\/src\/|src\/|packages\/)/, "").replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:")}:${o.line}`;
    }
  }
  return `${cf.functionName || "(anon)"}@${file}`;
};
const nodes = new Map(prof.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const selfUs = new Map();
prof.samples.forEach((s, i) => selfUs.set(s, (selfUs.get(s) ?? 0) + (prof.timeDeltas[i] ?? 0)));
const agg = new Map();
for (const [id, us] of selfUs) {
  const n = nodes.get(id);
  if (n.callFrame.functionName !== target) continue;
  const chain = [];
  for (let p = parent.get(id); p !== undefined && chain.length < depth; p = parent.get(p))
    chain.push(label(nodes.get(p).callFrame));
  const k = chain.join(" < ");
  agg.set(k, (agg.get(k) ?? 0) + us);
}
[...agg]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 15)
  .forEach(([k, us]) => console.log(`${(us / 1000).toFixed(1).padStart(7)}  ${k}`));
