// Resolve "src:<function text>" keys from the memo report to source locations. node srcmap.mjs <dist> <rr.json>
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
const files = all.filter((f) => f.endsWith(".js") && all.includes(f + ".map"));
const src = new Map(files.map((f) => [f, NodeFS.readFileSync(NodePath.join(dir, f), "utf8")]));
const maps = new Map();
const tm = (f) =>
  maps.get(f) ??
  (maps.set(f, new TraceMap(NodeFS.readFileSync(NodePath.join(dir, f + ".map"), "utf8"))),
  maps.get(f));
const locate = (text) => {
  for (const [f, s] of src) {
    const i = s.indexOf(text);
    if (i < 0) continue;
    const before = s.slice(0, i);
    const o = originalPositionFor(tm(f), {
      line: before.split("\n").length,
      column: i - before.lastIndexOf("\n") - 1,
    });
    return o.source
      ? `${o.source.replace(/^.*?(apps\/web\/src\/|src\/|packages\/)/, "").replace(/^.*node_modules\/\.pnpm\/[^/]+\/node_modules\//, "npm:")}:${o.line}`
      : f;
  }
  return "?";
};
const d = JSON.parse(NodeFS.readFileSync(file, "utf8"));
for (const [k, v] of d.memoMiss) {
  const m = k.match(/^src:(.*): ([^:]*)$/s);
  console.log(
    String(v).padStart(5),
    m ? `${locate(m[1].slice(0, 60))} : ${m[2]}` : k.slice(0, 160),
  );
}
