// Diff two .heapsnapshot files by (type,name): count and self size growth. Then print a shortest retaining path
// for the largest-growth class's biggest node. Usage: node --max-old-space-size=8192 heapdiff-lite.mjs a.heapsnapshot b.heapsnapshot
import * as NodeFS from "node:fs";
const load = (f) => {
  const s = JSON.parse(NodeFS.readFileSync(f, "utf8"));
  const m = s.snapshot.meta,
    nf = m.node_fields.length,
    ef = m.edge_fields.length;
  const nt = m.node_types[0],
    et = m.edge_types[0];
  const N = s.snapshot.node_count,
    nodes = s.nodes,
    edges = s.edges,
    strs = s.strings;
  const iType = m.node_fields.indexOf("type"),
    iName = m.node_fields.indexOf("name"),
    iSize = m.node_fields.indexOf("self_size"),
    iEC = m.node_fields.indexOf("edge_count");
  const eType = m.edge_fields.indexOf("type"),
    eName = m.edge_fields.indexOf("name_or_index"),
    eTo = m.edge_fields.indexOf("to_node");
  return { N, nodes, edges, strs, nf, ef, nt, et, iType, iName, iSize, iEC, eType, eName, eTo };
};
const agg = (g) => {
  const a = new Map();
  for (let i = 0; i < g.N; i++) {
    const o = i * g.nf,
      t = g.nt[g.nodes[o + g.iType]];
    if (t === "hidden" || t === "synthetic") continue;
    const name =
      t === "string" || t === "concatenated string" ? `(${t})` : g.strs[g.nodes[o + g.iName]];
    const k = `${t}:${name.slice(0, 80)}`;
    const e = a.get(k) ?? { n: 0, size: 0 };
    e.n++;
    e.size += g.nodes[o + g.iSize];
    a.set(k, e);
  }
  return a;
};
const path = (g, targetIdx) => {
  const parent = new Int32Array(g.N).fill(-1),
    via = new Int32Array(g.N).fill(-1);
  const q = [0];
  parent[0] = 0;
  let h = 0;
  const first = new Int32Array(g.N + 1);
  let acc = 0;
  for (let i = 0; i < g.N; i++) {
    first[i] = acc;
    acc += g.nodes[i * g.nf + g.iEC];
  }
  first[g.N] = acc;
  while (h < q.length) {
    const u = q[h++];
    for (let e = first[u]; e < first[u + 1]; e++) {
      const ty = g.et[g.edges[e * g.ef + g.eType]];
      if (ty === "weak" || ty === "shortcut") continue;
      const v = g.edges[e * g.ef + g.eTo] / g.nf;
      if (parent[v] === -1) {
        parent[v] = u;
        via[v] = e;
        q.push(v);
      }
    }
  }
  const out = [];
  let v = targetIdx;
  while (v !== 0 && v !== -1 && out.length < 25) {
    const e = via[v],
      ty = g.et[g.edges[e * g.ef + g.eType]];
    const nm =
      ty === "element" || ty === "hidden"
        ? g.edges[e * g.ef + g.eName]
        : g.strs[g.edges[e * g.ef + g.eName]];
    out.push(`${g.strs[g.nodes[v * g.nf + g.iName]].slice(0, 40)} <-[${ty}:${nm}]- `);
    v = parent[v];
  }
  return out.reverse().join("\n  ");
};
const [fa, fb] = process.argv.slice(2);
const A = load(fa),
  B = load(fb),
  aa = agg(A),
  ab = agg(B);
const rows = [...ab]
  .map(([k, v]) => ({
    k,
    dn: v.n - (aa.get(k)?.n ?? 0),
    ds: v.size - (aa.get(k)?.size ?? 0),
    n: v.n,
    size: v.size,
  }))
  .sort((x, y) => y.ds - x.ds)
  .slice(0, 15);
console.log("top self-size growth (a -> b):");
for (const r of rows)
  console.log(
    `${(r.ds / 1048576).toFixed(2)} MB  +${r.dn} objs  (now ${r.n}, ${(r.size / 1048576).toFixed(2)} MB)  ${r.k}`,
  );
const topKeys = rows.slice(0, 3).map((r) => r.k);
const PFX = process.env.STRING_PREFIX; // optional: also trace the largest string that starts with this text
for (const key of topKeys) {
  let best = -1,
    bs = -1;
  for (let i = 0; i < B.N; i++) {
    const o = i * B.nf,
      t = B.nt[B.nodes[o + B.iType]];
    const name =
      t === "string" || t === "concatenated string" ? `(${t})` : B.strs[B.nodes[o + B.iName]];
    if (`${t}:${name.slice(0, 80)}` === key && B.nodes[o + B.iSize] > bs) {
      bs = B.nodes[o + B.iSize];
      best = i;
    }
  }
  if (PFX && key === "string:(string)") {
    best = -1;
    bs = -1;
    for (let i = 0; i < B.N; i++) {
      const o = i * B.nf;
      if (
        B.nt[B.nodes[o + B.iType]] === "string" &&
        B.strs[B.nodes[o + B.iName]].startsWith(PFX) &&
        B.nodes[o + B.iSize] > bs
      ) {
        bs = B.nodes[o + B.iSize];
        best = i;
      }
    }
  }
  if (best >= 0) console.log(`\npath to largest ${key} (${bs} B):\n  ${path(B, best)}`);
}
