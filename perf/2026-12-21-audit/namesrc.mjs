// Map minified React component names to original source lines. node namesrc.mjs <dist> name...
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const [dist, ...names] = process.argv.slice(2);
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    NodePath.resolve(
      "../../node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
    ),
  ).href
);
const dir = NodePath.join(dist, "assets");
const files = NodeFS.readdirSync(dir).filter(
  (f) => f.endsWith(".js") && NodeFS.existsSync(NodePath.join(dir, `${f}.map`)),
);
for (const n of names) {
  const re = new RegExp(
    `function ${n}\\(|(?:const|let|var) ${n}=(?:\\(|memo|forwardRef|[a-z]+\\()`,
  );
  for (const f of files) {
    const s = NodeFS.readFileSync(NodePath.join(dir, f), "utf8");
    const m = re.exec(s);
    if (!m) continue;
    const before = s.slice(0, m.index);
    const o = originalPositionFor(
      new TraceMap(NodeFS.readFileSync(NodePath.join(dir, `${f}.map`), "utf8")),
      { line: before.split("\n").length, column: m.index - before.lastIndexOf("\n") - 1 },
    );
    console.log(n, o.source?.replace(/^.*?(apps\/web\/src\/|packages\/)/, "$1"), o.line);
    break;
  }
}
