// Replays synthetic turn-item.updated streams through the real client reducer, one thread, newest state only
// (as threads.ts keeps it). Samples heap, RSS and GC pauses; writes heap snapshots to --snapdir (never in the repo).
//   node --expose-gc --experimental-strip-types reducer-stream-bench.mjs --minutes 32 --snapdir <dir> --out samples.jsonl
// Add --wire to send each item through the server's projectTurnItemForWire first, as every real client gets it.
// Without it the bench feeds raw items that no client receives.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeV8 from "node:v8";
import * as NodeURL from "node:url";

const argv = process.argv.slice(2);
const flag = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const minutes = Number(flag("--minutes", "32"));
const evPerSec = Number(flag("--rate", "40"));
const snapDir = NodePath.resolve(flag("--snapdir", "snaps"));
const out = NodePath.resolve(flag("--out", "samples.jsonl"));
const root = NodePath.resolve(flag("--root", "."));
NodeFS.mkdirSync(snapDir, { recursive: true });
const imp = (p) => import(NodeURL.pathToFileURL(NodePath.join(root, p)).href);
const { applyOrchestrationV2ProjectionEvent } = await imp(
  "packages/client-runtime/src/state/orchestrationV2Projection.ts",
);
const { ThreadId, RunId, TurnItemId, ProjectId, ProviderInstanceId, MessageId } = await imp(
  "packages/contracts/src/index.ts",
);
const { projectTurnItemForWire } = argv.includes("--wire")
  ? await imp("apps/server/src/orchestration-v2/WireProjection.ts")
  : { projectTurnItemForWire: (item) => item };
const DateTime = await imp("packages/client-runtime/node_modules/effect/dist/DateTime.js");

const now = DateTime.makeUnsafe("2026-06-20T00:00:00.000Z");
const threadId = ThreadId.make("thread-bench");
const runId = RunId.make("run-bench");
const inst = ProviderInstanceId.make("codex");
const run = {
  id: runId,
  threadId,
  ordinal: 1,
  providerInstanceId: inst,
  modelSelection: { instanceId: inst, model: "m" },
  providerThreadId: null,
  userMessageId: MessageId.make("m1"),
  rootNodeId: null,
  activeAttemptId: null,
  status: "running",
  requestedAt: now,
  startedAt: now,
  completedAt: null,
  checkpointId: null,
  contextHandoffId: null,
};
let projection = {
  thread: {
    id: threadId,
    projectId: ProjectId.make("p"),
    title: "t",
    providerInstanceId: inst,
    modelSelection: { instanceId: inst, model: "m" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    activeProviderThreadId: null,
    lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
    forkedFrom: null,
    createdBy: "user",
    creationSource: "web",
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    lastVisitedAt: null,
    deletedAt: null,
  },
  runs: [run],
  attempts: [],
  nodes: [],
  subagents: [],
  providerSessions: [],
  providerThreads: [],
  providerTurns: [],
  runtimeRequests: [],
  messages: [],
  plans: [],
  turnItems: [],
  checkpointScopes: [],
  checkpoints: [],
  contextHandoffs: [],
  contextTransfers: [],
  visibleTurnItems: [],
  updatedAt: now,
};
const item = (id, output, ordinal, status) => ({
  id: TurnItemId.make(id),
  threadId,
  runId,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal,
  status,
  title: null,
  startedAt: now,
  completedAt: status === "completed" ? now : null,
  updatedAt: now,
  type: "command_execution",
  input: "pwd",
  output,
  exitCode: status === "completed" ? 0 : null,
});

const pauses = [];
const forced = [];
new PerformanceObserver((l) => {
  for (const e of l.getEntries())
    if (!forced.some(([a, b]) => e.startTime >= a - 1 && e.startTime <= b)) pauses.push(e.duration);
}).observe({ entryTypes: ["gc"] });
const mb = (b) => +(b / 1048576).toFixed(1);
const p95 = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)] : 0);
const chunk = "line of tool output with some typical text 0123456789\n".repeat(20); // ~1 KB
let liveBytes = 0,
  events = 0,
  ordinal = 1,
  turn = 0;
const t0 = Date.now();
const sample = (tag) => {
  const g0 = performance.now();
  global.gc();
  forced.push([g0, performance.now()]);
  const m = process.memoryUsage();
  const row = {
    tag,
    tMin: +((Date.now() - t0) / 60000).toFixed(2),
    events,
    turns: turn,
    items: projection.turnItems.length,
    heapUsedMb: mb(m.heapUsed),
    rssMb: mb(m.rss),
    externalMb: mb(m.external),
    expectedLiveMb: mb(liveBytes),
    gcCount: pauses.length,
    gcP95Ms: +p95(pauses).toFixed(2),
    gcMaxMs: +Math.max(0, ...pauses).toFixed(2),
    gcTotalMs: +pauses.reduce((a, b) => a + b, 0).toFixed(1),
  };
  NodeFS.appendFileSync(out, JSON.stringify(row) + "\n");
  return row;
};
const snap = (n) => NodeV8.writeHeapSnapshot(NodePath.join(snapDir, `snap-${n}.heapsnapshot`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const apply = (payload) => {
  const wire = JSON.parse(
    JSON.stringify(projectTurnItemForWire(payload), (k, v) => (v && v._isDateTime ? v : v)),
  ); // fresh copy per event, as from the socket
  // DateTime values do not survive JSON; keep the originals so the reducer sees the same shapes.
  wire.startedAt = payload.startedAt;
  wire.completedAt = payload.completedAt;
  wire.updatedAt = payload.updatedAt;
  const ev = {
    id: `e${events}`,
    type: "turn-item.updated",
    threadId,
    runId,
    occurredAt: now,
    payload: wire,
  };
  projection = applyOrchestrationV2ProjectionEvent(projection, ev) ?? projection;
  events += 1;
};
NodeFS.writeFileSync(out, "");
sample("start");
snap(0);
const snapsAt = [minutes / 2, minutes].map((m) => m * 60000);
let nextSnap = 0;
const tickMs = 1000 / evPerSec;
let lastSample = Date.now();
while (Date.now() - t0 < minutes * 60000) {
  turn += 1;
  for (let i = 0; i < 6; i++) {
    const id = `item-${turn}-${i}`;
    let output = "";
    ordinal += 1;
    for (let u = 0; u < 30; u++) {
      output += chunk;
      apply(item(id, output, ordinal, u === 29 ? "completed" : "running"));
      await sleep(tickMs);
    }
    liveBytes += output.length;
  }
  if (Date.now() - lastSample >= 60000) {
    lastSample = Date.now();
    sample("tick");
  }
  if (nextSnap < snapsAt.length && Date.now() - t0 >= snapsAt[nextSnap]) {
    sample("snap");
    snap(nextSnap + 1);
    nextSnap += 1;
  }
}
sample("end");
if (nextSnap < snapsAt.length) snap(nextSnap + 1);
