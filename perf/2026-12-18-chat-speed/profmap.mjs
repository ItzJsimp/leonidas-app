// Map a .cpuprofile from the built web app to original sources with the dist source maps.
// Prints self time and inclusive time per original function.
//   node profmap.mjs <profile> [--root C:/lcw/chat-speed] [--top 40] [--filter text]
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const argv = process.argv.slice(2);
const flag = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const root = flag("--root", "C:/lcw/chat-speed");
const top = Number(flag("--top", "40"));
const filter = flag("--filter", null);
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    NodePath.join(
      root,
      "node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
    ),
  ).href
);
const prof = JSON.parse(NodeFS.readFileSync(argv[0], "utf8"));
const maps = new Map();
const mapFor = (url) => {
  const file = NodePath.basename(url.split("?")[0]);
  if (!file.endsWith(".js")) return null;
  if (!maps.has(file)) {
    const p = NodePath.join(
      flag("--dist", NodePath.join(root, "apps/web/dist")),
      "assets",
      file + ".map",
    );
    maps.set(file, NodeFS.existsSync(p) ? new TraceMap(NodeFS.readFileSync(p, "utf8")) : null);
  }
  return maps.get(file);
};
const label = (cf) => {
  const m = cf.url ? mapFor(cf.url) : null;
  if (m && cf.lineNumber >= 0) {
    const o = originalPositionFor(m, { line: cf.lineNumber + 1, column: cf.columnNumber });
    if (o.source) {
      const src = o.source
        .replace(/^.*?(node_modules\/\.pnpm\/|apps\/web\/src\/|packages\/)/, "$1")
        .replace(/node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:");
      return `${o.name || cf.functionName || "(anon)"} @ ${src}:${o.line}`;
    }
  }
  return `${cf.functionName || "(anon)"} @ ${NodePath.basename(cf.url || "-")}`;
};
const nodes = new Map(prof.nodes.map((n) => [n.id, n]));
const parent = new Map();
for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const selfUs = new Map();
prof.samples.forEach((s, i) => selfUs.set(s, (selfUs.get(s) ?? 0) + (prof.timeDeltas[i] ?? 0)));
const self = new Map(),
  incl = new Map();
const lab = new Map();
const L = (id) => lab.get(id) ?? (lab.set(id, label(nodes.get(id).callFrame)), lab.get(id));
let total = 0;
for (const [id, us] of selfUs) {
  total += us;
  const k = L(id);
  self.set(k, (self.get(k) ?? 0) + us);
  const seen = new Set();
  for (let p = id; p !== undefined; p = parent.get(p)) {
    const kk = L(p);
    if (seen.has(kk)) continue;
    seen.add(kk);
    incl.set(kk, (incl.get(kk) ?? 0) + us);
  }
}
const idle = (self.get("(idle) @ -") ?? 0) / 1000;
console.log(
  `total ${(total / 1000).toFixed(0)} ms, idle ${idle.toFixed(0)} ms, busy ${(total / 1000 - idle).toFixed(0)} ms`,
);
const show = (title, m) => {
  console.log(`\n== ${title}`);
  [...m]
    .filter(([k]) => !filter || k.includes(filter))
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .forEach(([k, us]) => console.log(`${(us / 1000).toFixed(1).padStart(8)}  ${k}`));
};
show("self ms", self);
show("inclusive ms", incl);
