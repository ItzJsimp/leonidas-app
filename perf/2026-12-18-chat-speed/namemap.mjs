// Map minified component names to source names via the dist source maps.
// node namemap.mjs <dist> name1 name2 ...
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const [dist, ...names] = process.argv.slice(2);
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    "C:/lcw/chat-speed/node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
  ).href
);
const files = NodeFS.readdirSync(NodePath.join(dist, "assets")).filter(
  (f) =>
    f.endsWith(".js") && NodeFS.readdirSync(NodePath.join(dist, "assets")).includes(f + ".map"),
);
const src = new Map(
  files.map((f) => [f, NodeFS.readFileSync(NodePath.join(dist, "assets", f), "utf8")]),
);
const maps = new Map();
const tm = (f) =>
  maps.get(f) ??
  (maps.set(
    f,
    new TraceMap(NodeFS.readFileSync(NodePath.join(dist, "assets", f + ".map"), "utf8")),
  ),
  maps.get(f));
for (const n of names) {
  const esc = n.replace(/[$]/g, "\\$");
  const re = new RegExp(
    `(?:function\\s+${esc}\\s*\\(|(?<![\\w$.])${esc}=(?:\\(|function|[\\w$]+=>|\\w+\\.memo|\\w+\\.forwardRef|\\(0,))`,
    "g",
  );
  const hits = [];
  for (const [f, s] of src) {
    for (const m of s.matchAll(re)) {
      const before = s.slice(0, m.index);
      const line = before.split("\n").length;
      const col = m.index - before.lastIndexOf("\n") - 1 + (m[0].startsWith("function") ? 9 : 0);
      const o = originalPositionFor(tm(f), { line, column: col });
      if (o.source)
        hits.push(
          `${o.name ?? "?"} @ ${o.source.replace(/^.*?(apps\/web\/src\/|src\/|packages\/)/, "").replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:")}:${o.line}`,
        );
      if (hits.length > 3) break;
    }
  }
  console.log(`${n.padEnd(6)} -> ${[...new Set(hits)].slice(0, 3).join(" | ") || "?"}`);
}
