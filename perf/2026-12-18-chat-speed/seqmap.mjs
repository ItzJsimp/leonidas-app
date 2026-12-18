// Print the commit sequence from a --react-renders result, with update roots mapped to source.
// node seqmap.mjs <dist> <rr.json>
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const [dist, file] = process.argv.slice(2);
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    "C:/lcw/chat-speed/node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
  ).href
);
const dir = NodePath.join(dist, "assets");
const all = NodeFS.readdirSync(dir);
const src = new Map(
  all
    .filter((f) => f.endsWith(".js") && all.includes(f + ".map"))
    .map((f) => [f, NodeFS.readFileSync(NodePath.join(dir, f), "utf8")]),
);
const maps = new Map();
const tm = (f) =>
  maps.get(f) ??
  (maps.set(f, new TraceMap(NodeFS.readFileSync(NodePath.join(dir, f + ".map"), "utf8"))),
  maps.get(f));
const cache = new Map();
const locate = (text) => {
  if (cache.has(text)) return cache.get(text);
  let out = "?";
  for (const [f, s] of src) {
    const i = s.indexOf(text);
    if (i < 0) continue;
    const before = s.slice(0, i);
    const o = originalPositionFor(tm(f), {
      line: before.split("\n").length,
      column: i - before.lastIndexOf("\n") - 1,
    });
    out = o.source
      ? `${o.source
          .replace(/^.*?(apps\/web\/src\/|src\/|packages\/)/, "")
          .replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:")
          .replace(/^.*\//, "")}:${o.line}`
      : f;
    break;
  }
  cache.set(text, out);
  return out;
};
const d = JSON.parse(NodeFS.readFileSync(file, "utf8"));
for (const c of d.seq) {
  if (c.n < 15) continue;
  const roots = c.roots.map(
    ([k, v]) => (k.startsWith("src:") ? locate(k.slice(4, 50)) : k) + (v > 1 ? `x${v}` : ""),
  );
  console.log(
    `${String(c.t).padStart(5)} ms ${String(c.n).padStart(5)} fibers  ${roots.join(", ")}`,
  );
}
