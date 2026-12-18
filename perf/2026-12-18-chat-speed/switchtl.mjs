// Timeline of main-thread tasks after each "bench-switch" mark in a trace. node switchtl.mjs <trace> [--dist d] [--window 1000]
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const argv = process.argv.slice(2);
const dist = argv.includes("--dist")
  ? argv[argv.indexOf("--dist") + 1]
  : "C:/lcw/chat-speed/apps/web/dist";
const win = Number(argv.includes("--window") ? argv[argv.indexOf("--window") + 1] : 1000) * 1000;
const { TraceMap, originalPositionFor } = await import(
  NodeURL.pathToFileURL(
    "C:/lcw/chat-speed/node_modules/.pnpm/@jridgewell+trace-mapping@0.3.31/node_modules/@jridgewell/trace-mapping/dist/trace-mapping.mjs",
  ).href
);
const d = JSON.parse(NodeFS.readFileSync(argv[0], "utf8"));
const ev = d.traceEvents ?? d;
const maps = new Map();
const map = (f) => {
  const file = NodePath.basename((f.url || "").split("?")[0]);
  if (!maps.has(file)) {
    const p = NodePath.join(dist, "assets", file + ".map");
    maps.set(file, NodeFS.existsSync(p) ? new TraceMap(NodeFS.readFileSync(p, "utf8")) : null);
  }
  const m = maps.get(file);
  if (!m) return `${f.functionName || "(anon)"}@${file}`;
  const o = originalPositionFor(m, { line: f.lineNumber, column: Math.max(0, f.columnNumber - 1) });
  return `${o.name || f.functionName || "(anon)"}@${(o.source || file).replace(/^.*\//, "")}:${o.line}`;
};
const names = new Map(
  ev.filter((e) => e.name === "thread_name").map((e) => [`${e.pid}:${e.tid}`, e.args.name]),
);
const tcount = new Map();
for (const e of ev)
  if (e.name === "RunTask" && names.get(`${e.pid}:${e.tid}`) === "CrRendererMain")
    tcount.set(`${e.pid}:${e.tid}`, (tcount.get(`${e.pid}:${e.tid}`) ?? 0) + 1);
const main = [...tcount].sort((a, b) => b[1] - a[1])[0][0];
const m = ev.filter((e) => `${e.pid}:${e.tid}` === main).sort((a, b) => a.ts - b.ts);
const marks = ev
  .filter((e) => e.name === "bench-switch")
  .map((e) => e.ts)
  .sort((a, b) => a - b);
const tasks = m.filter((e) => e.name === "RunTask" && e.ph === "X");
for (const t0 of marks.slice(0, Number(argv.includes("--n") ? argv[argv.indexOf("--n") + 1] : 3))) {
  console.log(`\n== switch at ${(t0 / 1000).toFixed(0)}`);
  let busy = 0;
  for (const t of tasks.filter((t) => t.ts + t.dur >= t0 && t.ts < t0 + win && t.dur > 3000)) {
    busy += t.dur;
    const inner = m.filter((e) => e.ts >= t.ts && e.ts < t.ts + t.dur && e.ph === "X");
    const sum = (n) => inner.filter((e) => e.name === n).reduce((a, e) => a + e.dur, 0) / 1000;
    const kinds = [
      ...new Set(
        inner
          .filter((e) =>
            [
              "TimerFire",
              "FireAnimationFrame",
              "EventDispatch",
              "FunctionCall",
              "RunMicrotasks",
              "HandlePostMessage",
              "XHRReadyStateChange",
              "ResourceReceivedData",
            ].includes(e.name),
          )
          .map((e) => (e.name === "EventDispatch" ? `Event:${e.args?.data?.type}` : e.name)),
      ),
    ].slice(0, 3);
    const fc = inner.find((e) => e.name === "FunctionCall" && e.args?.data?.url);
    const src = fc
      ? map({
          url: fc.args.data.url,
          lineNumber: fc.args.data.lineNumber,
          columnNumber: fc.args.data.columnNumber,
          functionName: fc.args.data.functionName,
        })
      : "";
    console.log(
      `${String(Math.round((t.ts - t0) / 1000)).padStart(5)} ms  ${(t.dur / 1000).toFixed(1).padStart(6)} ms  style ${sum("UpdateLayoutTree").toFixed(1).padStart(5)} layout ${sum("Layout").toFixed(1).padStart(5)} gc ${(sum("MinorGC") + sum("MajorGC")).toFixed(1).padStart(4)}  ${kinds.join(",")}  ${src}`,
    );
  }
  console.log(`   busy in window (tasks > 3 ms): ${(busy / 1000).toFixed(0)} ms`);
}
