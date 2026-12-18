// Sampled allocation profile -> self and inclusive bytes per original function. node allocmap.mjs <heapprofile> [--dist d]
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const argv = process.argv.slice(2);
const dist = argv.includes("--dist")
  ? argv[argv.indexOf("--dist") + 1]
  : "C:/lcw/chat-speed/apps/web/dist";
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    "C:/lcw/chat-speed/node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
  ).href
);
const prof = JSON.parse(NodeFS.readFileSync(argv[0], "utf8"));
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
        return `${o.name || cf.functionName || "(anon)"} @ ${o.source.replace(/^.*?(apps\/web\/src\/|src\/|packages\/)/, "").replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:")}:${o.line}`;
    }
  }
  return `${cf.functionName || "(anon)"} @ ${file || "-"}`;
};
const self = new Map(),
  incl = new Map();
let total = 0;
const walk = (node, chain) => {
  const k = label(node.callFrame);
  const s = node.selfSize;
  total += s;
  self.set(k, (self.get(k) ?? 0) + s);
  const seen = new Set(chain);
  const next = [...chain, k];
  for (const c of new Set(next)) incl.set(c, (incl.get(c) ?? 0) + s);
  for (const ch of node.children) walk(ch, next);
};
walk(prof.head, []);
const show = (t, m, n) => {
  console.log(`\n== ${t}`);
  [...m]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .forEach(([k, b]) => console.log(`${(b / 1048576).toFixed(1).padStart(7)} MB  ${k}`));
};
console.log(`sampled total ${(total / 1048576).toFixed(1)} MB`);
show("self", self, 25);
show(
  "inclusive (app code)",
  new Map([...incl].filter(([k]) => !k.includes("npm:") && !k.startsWith("(root)"))),
  30,
);
