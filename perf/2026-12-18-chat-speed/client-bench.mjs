// Client bench: boot one checkout's server on a copy of the fixture DB, drive its built web UI in headed Chrome.
// Times app start (reload -> first sidebar row), thread switch per size, long-thread scroll; records long tasks
// and heap / DOM nodes / listeners after each cycle (leak signal). One JSON line per run.
//   node client-bench.mjs --root C:/lcw/perf-new --label new --cycles 10 --out client.jsonl
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const argv = process.argv.slice(2);
const flag = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const root = NodePath.resolve(flag("--root", "."));
const label = flag("--label", "run");
const fixture = NodePath.resolve(flag("--fixture", "C:/lcw/chat-speed-fixture"));
// --home <dir>: reuse one server home across runs (copies the DB once). Faster for iteration, not for A/B.
const keepHome = flag("--home", null);
const profileOut = flag("--profile", null);
// --trace <file>: Chrome timeline trace of switch cycle 1 (layout, style, paint with JS stacks).
const traceOut = flag("--trace", null);
const cycles = Number(flag("--cycles", "10"));
const out = NodePath.resolve(flag("--out", "client.jsonl"));
const pw = await import(
  NodeURL.pathToFileURL(
    NodePath.join(
      root,
      "node_modules/.pnpm/playwright-core@1.60.0/node_modules/playwright-core/index.mjs",
    ),
  ).href
);
const meta = JSON.parse(NodeFS.readFileSync(NodePath.join(fixture, "fixture.json"), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const stat = (xs) => ({
  p50: +pct(xs, 0.5).toFixed(1),
  p95: +pct(xs, 0.95).toFixed(1),
  max: +Math.max(...xs).toFixed(1),
  n: xs.length,
});

const home = keepHome
  ? NodePath.resolve(keepHome)
  : NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "leonidas-cbench-"));
NodeFS.mkdirSync(NodePath.join(home, "userdata"), { recursive: true });
if (!NodeFS.existsSync(NodePath.join(home, "userdata", "statev2.sqlite")))
  NodeFS.copyFileSync(
    NodePath.join(fixture, "statev2.sqlite"),
    NodePath.join(home, "userdata", "statev2.sqlite"),
  );
const env = {
  ...process.env,
  T3CODE_HOME: home,
  T3CODE_NO_BROWSER: "1",
  ELECTRON_RUN_AS_NODE: "1",
  LEONIDAS_SCRIBE_ENGINE_BIN: "",
  // --dist <dir>: serve this web build (A/B two builds with one server checkout).
  ...(flag("--dist", null) ? { LEONIDAS_WEB_DIST: NodePath.resolve(flag("--dist", null)) } : {}),
};
const entry = NodePath.join(root, "apps/server/src/bin.ts");
const port = await new Promise((res) => {
  const s = NodeNet.createServer().listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const origin = `http://127.0.0.1:${port}`;
const server = NodeChildProcess.spawn(
  process.execPath,
  [entry, "--base-dir", home, "--host", "127.0.0.1", "--port", String(port), "--no-browser"],
  { cwd: root, env },
);
let log = "";
server.stdout.on("data", (d) => (log = (log + d).slice(-4000)));
server.stderr.on("data", (d) => (log = (log + d).slice(-4000)));
let browser;
function cleanup() {
  browser?.close().catch(() => {});
  if (server.exitCode === null)
    NodeChildProcess.spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  if (!keepHome)
    try {
      NodeFS.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
    } catch (e) {
      console.error(`[cbench] temp home not removed: ${e.code} ${home}`);
    }
}
function fail(why) {
  console.error(`[cbench] FAIL ${why}\n${log.slice(-1500)}`);
  cleanup();
  process.exit(1);
}
let envId;
for (const t0 = Date.now(); Date.now() - t0 < 600_000; await sleep(250)) {
  if (server.exitCode !== null) fail(`server exited ${server.exitCode}`);
  try {
    const r = await fetch(`${origin}/.well-known/t3/environment`);
    if (r.ok) {
      envId = (await r.json()).environmentId;
      break;
    }
  } catch {}
}
if (!envId) fail("server not ready");
const cli = NodeChildProcess.spawnSync(
  process.execPath,
  [entry, "auth", "pairing", "create", "--base-dir", home, "--base-url", origin],
  { cwd: root, env, encoding: "utf8", timeout: 60_000 },
);
const pairUrl = (cli.stdout.match(/https?:\/\/\S+\/pair#token=\S+/) || [])[0];
if (!pairUrl) fail(`no pairing url: ${cli.stdout.slice(0, 300)} ${cli.stderr.slice(0, 300)}`);

browser = await pw.chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  // Headed by default: headless rasters in software, so its paint times do not match the app. --headless opts out.
  headless: argv.includes("--headless"),
  args: argv.includes("--headless") ? [] : ["--window-position=-2400,0", "--window-size=1440,1000"],
});
// --phone: 390 x 844 touch viewport (phone web app check).
const phone = argv.includes("--phone");
const page = await (
  await browser.newContext(
    phone
      ? {
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 3,
        }
      : { viewport: { width: 1440, height: 900 } },
  )
).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
const startProf = async () => {
  if (!profileOut) return;
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
};
const stopProf = async (name) => {
  if (!profileOut) return;
  const { profile } = await cdp.send("Profiler.stop");
  NodeFS.writeFileSync(`${profileOut}.${name}.cpuprofile`, JSON.stringify(profile));
};
const installObserver = () =>
  page.evaluate(() => {
    window.__lt = [];
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => window.__lt.push(e.duration)),
    ).observe({ type: "longtask", buffered: true });
  });
const takeLongTasks = () => page.evaluate(() => window.__lt.splice(0));
const metrics = async () => {
  await cdp.send("HeapProfiler.collectGarbage");
  const m = Object.fromEntries(
    (await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]),
  );
  return {
    heapMb: +(m.JSHeapUsedSize / 2 ** 20).toFixed(1),
    nodes: m.Nodes,
    listeners: m.JSEventListeners,
  };
};
const firstRow = () =>
  page.waitForSelector("[data-timeline-row-id]", { timeout: 120_000 }).catch(async (e) => {
    await page.screenshot({ path: `${NodeOS.tmpdir()}/cbench-fail-${label}.png` }).catch(() => {});
    fail(
      `no sidebar row at ${page.url()}: ${(await page.innerText("body").catch(() => "")).slice(0, 600)}`,
    );
  });

// 1. App start: pair once, open a mid-size thread (warm-up), then reloads until its timeline rows show.
// --rpc-cost: time each WebSocket message handler (sync part) and attribute it to the RPC method.
if (argv.includes("--rpc-cost"))
  await page.addInitScript(() => {
    const tagOf = new Map();
    const cost = (window.__rpcCost = new Map());
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      if (typeof data === "string") {
        const m = data.match(/"id":"?(\d+)"?,"tag":"([^"]+)"/);
        if (m) tagOf.set(m[1], m[2]);
      }
      return send.call(this, data);
    };
    const add = WebSocket.prototype.addEventListener;
    WebSocket.prototype.addEventListener = function (type, fn, opts) {
      if (type !== "message" || typeof fn !== "function") return add.call(this, type, fn, opts);
      return add.call(
        this,
        type,
        function (event) {
          const t = performance.now();
          const r = fn.call(this, event);
          const ms = performance.now() - t;
          const head = typeof event.data === "string" ? event.data.slice(0, 120) : "";
          const id = (head.match(/"requestId":"?(\d+)/) || [])[1];
          const tag = id === "0" ? "config-stream" : (tagOf.get(id) ?? (id ? "stream" : "other"));
          const c = cost.get(tag) ?? { ms: 0, n: 0, kb: 0 };
          c.ms += ms;
          c.n++;
          c.kb += (event.data?.length ?? 0) / 1024;
          cost.set(tag, c);
          return r;
        },
        opts,
      );
    };
  });
// --inject-css <css>: experiment only, added on every page load (for example hide one element to measure its cost).
const injectCss = flag("--inject-css", null);
if (injectCss)
  await page.addInitScript((css) => {
    const add = () =>
      document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
    document.head ? add() : addEventListener("DOMContentLoaded", add);
  }, injectCss);
// --react-renders: install a minimal devtools hook that counts commits and rendered components
// (fibers with the PerformedWork flag). Works on the production build. Analysis only, not for timing.
if (argv.includes("--react-renders"))
  await page.addInitScript(() => {
    const w = window;
    w.__rr = { on: false, commits: 0, renders: new Map(), memoMiss: new Map() };
    const nameOf = (f) => {
      const t = f.type;
      if (!t) return null;
      return (
        t.displayName ||
        t.name ||
        t.render?.displayName ||
        t.render?.name ||
        t.type?.displayName ||
        t.type?.name ||
        "(anon)"
      );
    };
    w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      renderers: new Map(),
      inject() {
        return 1;
      },
      checkDCE() {},
      onScheduleFiberRoot() {},
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
      onCommitFiberRoot(_id, root) {
        const rr = w.__rr;
        if (!rr.on) return;
        rr.commits++;
        const seq = rr.seq
          ? { t: Math.round(performance.now() - rr.t0), n: 0, names: new Map() }
          : null;
        // Like React DevTools: a subtree whose child pointer did not change was not rendered.
        // Each entry: fiber, did its nearest component ancestor render, nearest named ancestor.
        const stack = [[root.current, false, "root"]];
        const roots = seq ? new Map() : null;
        while (stack.length) {
          const [f, parentRendered, named] = stack.pop();
          const isComp = f.tag === 0 || f.tag === 1 || f.tag === 11 || f.tag === 14 || f.tag === 15;
          const rendered = f.alternate === null || (f.flags & 1) === 1;
          const nm = isComp ? nameOf(f) : null;
          const here = isComp && nm && nm !== "(anon)" && nm.length > 3 ? nm : named;
          if (roots && isComp && rendered && !parentRendered && f.alternate !== null) {
            const inner = f.type?.type ?? f.type?.render ?? f.type;
            const k =
              nm && nm.length > 3 && nm !== "(anon)" ? nm : `src:${String(inner).slice(0, 60)}`;
            roots.set(k, (roots.get(k) ?? 0) + 1);
          }
          const childParentRendered = isComp ? rendered : parentRendered;
          if (rr.on && rendered && (f.tag === 14 || f.tag === 15) && f.alternate) {
            const a = f.alternate.memoizedProps ?? {},
              b = f.memoizedProps ?? {};
            const changed = Object.keys(b)
              .filter((k) => a[k] !== b[k] && k !== "children")
              .map((k) =>
                a[k] &&
                b[k] &&
                typeof b[k] === "object" &&
                !Array.isArray(b[k]) &&
                !(b[k] instanceof Map) &&
                Object.keys(b[k]).length < 12
                  ? `${k}{${Object.keys(b[k])
                      .filter((j) => a[k][j] !== b[k][j])
                      .join("|")}}`
                  : k,
              )
              .sort();
            const inner = f.type?.type ?? f.type?.render ?? f.type;
            const id = nm === "(anon)" || nm.length <= 3 ? `src:${String(inner).slice(0, 90)}` : nm;
            const k = `${id}: ${changed.join(",") || "(state/context)"}`;
            rr.memoMiss.set(k, (rr.memoMiss.get(k) ?? 0) + 1);
          }
          if (rendered && isComp) {
            const n = nameOf(f);
            rr.renders.set(n, (rr.renders.get(n) ?? 0) + 1);
            if (seq) (seq.n++, seq.names.set(n, (seq.names.get(n) ?? 0) + 1));
          }
          if (f.sibling) stack.push([f.sibling, parentRendered, named]);
          if (f.child && (f.alternate === null || f.child !== f.alternate.child))
            stack.push([f.child, childParentRendered, here]);
        }
        if (seq)
          rr.seq.push({
            t: seq.t,
            n: seq.n,
            roots: [...roots].slice(0, 16),
            top: [...seq.names].sort((a, b) => b[1] - a[1]).slice(0, 8),
          });
      },
    };
  });
await page.goto(pairUrl);
await page.waitForURL((u) => !u.pathname.startsWith("/pair"), { timeout: 120_000 });
await page.goto(`${origin}/${envId}/${encodeURIComponent(meta.threadIds.p40)}`);
await firstRow();
const start = [];
for (let i = 0; i < 11; i++) {
  const t = Date.now();
  await page.reload();
  await firstRow();
  if (i > 0) start.push(Date.now() - t);
}
await installObserver();
// --variants <json>: experiment only. [{name, re}] : per variant, reload, delete CSS rules whose selector
// matches re (null = keep all), run switch cycles. Prints one line per variant and exits.
const stripRules = (re) =>
  page.evaluate((src) => {
    const rx = new RegExp(src);
    let n = 0;
    const walk = (list) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const r = list[i];
        if (r.selectorText && rx.test(r.selectorText)) {
          (r.parentRule ?? r.parentStyleSheet).deleteRule(i);
          n++;
        } else if (r.cssRules) walk(r.cssRules);
      }
    };
    for (const sh of document.styleSheets) {
      try {
        walk(sh.cssRules);
      } catch {}
    }
    return n;
  }, re);
const variantsFile = flag("--variants", null);
const runVariants = async () => {
  const variants = JSON.parse(NodeFS.readFileSync(variantsFile, "utf8"));
  const rounds = Number(flag("--rounds", "2"));
  const res = {};
  for (let round = 0; round < rounds; round++)
    for (const v of variants) {
      await page.reload();
      await firstRow();
      const n = v.re ? await stripRules(v.re) : 0;
      await installObserver();
      const lt = [],
        ms = [];
      for (let c = 0; c <= cycles; c++)
        for (const [, id] of Object.entries(meta.threadIds)) {
          await takeLongTasks();
          const t = await openThread(id);
          await sleep(250);
          const l = await takeLongTasks();
          if (c > 0) (ms.push(t), lt.push(Math.max(0, ...l)));
        }
      (res[v.name] ??= { rules: n, ms: [], lt: [] }).ms.push(...ms);
      res[v.name].lt.push(...lt);
      console.error(
        `[variant] r${round} ${v.name} rules=${n} switch p50 ${stat(ms).p50} lt p50 ${stat(lt).p50}`,
      );
    }
  for (const [k, v] of Object.entries(res))
    console.log(
      JSON.stringify({
        variant: k,
        rules: v.rules,
        switch: stat(v.ms),
        longTask: { ...stat(v.lt), p90: pct(v.lt, 0.9) },
      }),
    );
  cleanup();
  process.exit(0);
};
// --strip-has: experiment only. Delete every CSS rule with :has() to measure the upper bound of a :has() fix.
if (argv.includes("--strip-has") || argv.includes("--strip-has-nonsubject"))
  console.error(
    "[cbench] stripped :has rules:",
    await page.evaluate((nonSubjectOnly) => {
      let n = 0;
      // Non-subject :has = a combinator follows the :has() compound, e.g. :is(.g:has(x) *) or body:has(x) .y.
      const nonSubject = (sel) => {
        let out = "";
        for (let i = 0; i < sel.length; i++) {
          if (sel.startsWith(":has(", i)) {
            let d = 0,
              j = i + 4;
            for (; j < sel.length; j++) {
              if (sel[j] === "(") d++;
              else if (sel[j] === ")" && --d === 0) break;
            }
            out += ":has()";
            i = j;
          } else out += sel[i];
        }
        return /:has\(\)[^,]*?[ >~+]/.test(out);
      };
      const walk = (list) => {
        for (let i = list.length - 1; i >= 0; i--) {
          const r = list[i];
          if (
            r.selectorText?.includes(":has(") &&
            (!nonSubjectOnly || nonSubject(r.selectorText))
          ) {
            list === r.parentRule?.cssRules
              ? r.parentRule.deleteRule(i)
              : r.parentStyleSheet.deleteRule(i);
            n++;
          } else if (r.cssRules) walk(r.cssRules);
        }
      };
      for (const sh of document.styleSheets) {
        try {
          walk(sh.cssRules);
        } catch {}
      }
      return n;
    }, argv.includes("--strip-has-nonsubject")),
  );

// 2. Thread switch: client-side navigation, time until timeline rows show and loading is gone.
const threads = Object.entries(meta.threadIds);
const openThread = async (id) =>
  page.evaluate(
    async ({ url }) => {
      const t = performance.now();
      performance.mark("bench-switch");
      history.pushState({}, "", url);
      dispatchEvent(new PopStateEvent("popstate"));
      for (;;) {
        await new Promise((r) => requestAnimationFrame(r));
        const rows = document.querySelectorAll("[data-timeline-row-id]").length;
        if (
          rows > 0 &&
          !document.querySelector("[data-timeline-loading]") &&
          location.pathname === new URL(url).pathname
        )
          break;
        if (performance.now() - t > 60_000) return -1;
      }
      return performance.now() - t;
    },
    { url: `${origin}/${envId}/${encodeURIComponent(id)}` },
  );
if (variantsFile) await runVariants();
if (argv.includes("--rpc-cost")) {
  for (const [, id] of threads) (await openThread(id), await sleep(800));
  await page.evaluate(() => window.__rpcCost.clear());
  for (let c = 0; c < 2; c++)
    for (const [, id] of threads) (await openThread(id), await sleep(2500));
  const rows = await page.evaluate(() =>
    [...window.__rpcCost]
      .map(([tag, c]) => ({ tag, ms: Math.round(c.ms), n: c.n, kb: Math.round(c.kb) }))
      .sort((a, b) => b.ms - a.ms),
  );
  console.log(JSON.stringify({ label, switches: threads.length * 2, rows }));
  cleanup();
  process.exit(0);
}
// --phone-check: open the sidebar sheet, tap a chat row, check the sheet closes and the chat opens.
if (phone) {
  const out = [];
  await page.screenshot({ path: `${NodeOS.tmpdir()}/phone-${label}-start.png` });
  console.log(
    JSON.stringify({
      tabBar: await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '[data-slot="phone-tab-bar"] a, [data-slot="phone-tab-bar"] button',
          ),
        ].map((e) => e.getAttribute("aria-label") || e.textContent.trim()),
      ),
    }),
  );
  console.log(
    JSON.stringify({
      topButtons: await page.evaluate(() =>
        [...document.querySelectorAll("button")]
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return r.top < 80 && r.left < 80 && r.width > 0;
          })
          .map((b) => ({
            label: b.getAttribute("aria-label"),
            slot: b.getAttribute("data-slot"),
            sidebar: b.getAttribute("data-sidebar"),
          })),
      ),
    }),
  );
  if (argv.includes("--phone-probe")) (cleanup(), process.exit(0));
  const tapBox = async (locator) => {
    const b = await locator.boundingBox({ timeout: 2_000 }).catch(() => null);
    if (b) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    return b !== null;
  };
  const dismissConsent = async () => {
    for (const name of ["Decline", "Not now", "Skip"]) {
      const button = page.locator("button").filter({ hasText: new RegExp(`^${name}$`) });
      if ((await button.count()) && (await tapBox(button.first()))) await sleep(700);
    }
  };
  await sleep(3000);
  await dismissConsent();
  for (let i = 0; i < 3; i++) {
    await dismissConsent();
    await page.screenshot({ path: `${NodeOS.tmpdir()}/phone-${label}-pre${i}.png` });
    const before = new URL(page.url()).pathname;
    const tapAt = async (locator) => {
      const b = await locator.boundingBox({ timeout: 5_000 }).catch(() => null);
      if (!b) return false;
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      return true;
    };
    if (!(await tapAt(page.locator('button[aria-label^="Open the menu"]').first()))) {
      console.error("[phone] no menu button");
      cleanup();
      process.exit(1);
    }
    await sleep(700);
    await page.screenshot({ path: `${NodeOS.tmpdir()}/phone-${label}-${i}-menu.png` });
    console.error(`[phone] round ${i}: menu tapped`);
    const rows = page.locator("[data-thread-item]");
    const count = await rows.count();
    let tapped = null;
    for (let n = 1; n < Math.min(count, 8); n++) {
      const key = await rows.nth(n + i).getAttribute("data-thread-item");
      if (key && !before.includes(key.split(":").at(-1))) {
        await tapAt(rows.nth(n + i));
        tapped = key;
        break;
      }
    }
    await sleep(1500);
    const after = new URL(page.url()).pathname;
    const sheetOpen = await page
      .locator('[data-mobile="true"][data-state="open"], [data-slot="sidebar"][data-mobile="true"]')
      .count();
    await page.screenshot({ path: `${NodeOS.tmpdir()}/phone-${label}-${i}.png` });
    out.push({
      tapped: tapped?.slice(-12),
      navigated: after !== before && tapped !== null && after.includes(tapped.split(":").at(-1)),
      sheetElements: sheetOpen,
      rowsVisible: count,
    });
  }
  console.log(JSON.stringify({ label, phone: out, errors: errors.slice(0, 3) }));
  cleanup();
  process.exit(0);
}
// --probe-net: HTTP requests and websocket frames during each switch (revisits).
if (argv.includes("--probe-net")) {
  await cdp.send("Network.enable");
  let log = [];
  const t = () => performance.now();
  cdp.on("Network.requestWillBeSent", (e) =>
    log.push({ at: t(), kind: "http", url: e.request.url.replace(origin, "").slice(0, 90) }),
  );
  cdp.on("Network.webSocketFrameSent", (e) =>
    log.push({ at: t(), kind: "ws>", url: e.response.payloadData.slice(0, 110) }),
  );
  cdp.on("Network.webSocketFrameReceived", (e) =>
    log.push({
      at: t(),
      kind: "ws<",
      url: e.response.payloadData.slice(0, 110),
      bytes: e.response.payloadData.length,
    }),
  );
  for (const [, id] of threads) (await openThread(id), await sleep(800)); // warm
  const totals = { refresh: 0, wsInKb: 0, providerPushes: 0 };
  for (let c = 0; c < 2; c++)
    for (const [k, id] of threads) {
      log = [];
      const t0 = t();
      const ms = await openThread(id);
      await sleep(2500);
      totals.refresh += log.filter(
        (x) => x.kind === "ws>" && x.url.includes("server.refreshProviders"),
      ).length;
      totals.providerPushes += log.filter(
        (x) => x.kind === "ws<" && x.url.includes('"providerStatuses"'),
      ).length;
      totals.wsInKb +=
        log.filter((x) => x.kind === "ws<").reduce((a, x) => a + (x.bytes ?? 0), 0) / 1024;
      if (argv.includes("--verbose")) {
        console.log(`== ${k} switch ${Math.round(ms)} ms`);
        for (const x of log)
          console.log(
            `${String(Math.round(x.at - t0)).padStart(5)} ${x.kind} ${x.bytes ?? ""} ${x.url}`,
          );
      }
    }
  console.log(
    JSON.stringify({
      label,
      switches: threads.length * 2,
      ...totals,
      wsInKb: Math.round(totals.wsInKb),
    }),
  );
  // Idle: 25 s on one chat, websocket bytes by RPC tag.
  const tagOf = new Map();
  cdp.on("Network.webSocketFrameSent", (e) => {
    const m = e.response.payloadData.match(/"id":"?(\d+)"?,"tag":"([^"]+)"/);
    if (m) tagOf.set(m[1], m[2]);
  });
  log = [];
  await sleep(25_000);
  const byTag = {};
  for (const x of log.filter((x) => x.kind === "ws<")) {
    const id = (x.url.match(/"requestId":"?(\d+)/) || [])[1];
    const tag = tagOf.get(id) ?? (id === "0" ? "config-stream" : `req${id}`);
    byTag[tag] = (byTag[tag] ?? 0) + Math.round((x.bytes ?? 0) / 1024);
  }
  console.log(JSON.stringify({ label, idle25sKbByTag: byTag }));
  cleanup();
  process.exit(0);
}
// --probe-details: details card text on first visit and on a revisit (cached breakdown).
if (argv.includes("--probe-details")) {
  const text = () =>
    page.evaluate(
      () =>
        document
          .querySelector("[data-thread-details-card]")
          ?.innerText.replace(/\s+/g, " ")
          .slice(0, 600) ?? null,
    );
  const res = [];
  for (const k of ["p40", "largest"]) {
    await openThread(meta.threadIds[k]);
    await sleep(3000);
    const first = await text();
    await openThread(meta.threadIds.p60);
    await sleep(1500);
    await openThread(meta.threadIds[k]);
    await sleep(1500);
    const again = await text();
    res.push({
      k,
      hasBreakdown: /Free|System|Tools|Messages|Conversation/i.test(first ?? ""),
      same: first === again,
      len: first?.length ?? 0,
    });
  }
  console.log(JSON.stringify({ label, details: res }));
  cleanup();
  process.exit(0);
}
// --probe-task <threadId>: the task bar this chat shows (checks the linked-card read).
if (flag("--probe-task", null)) {
  await openThread(flag("--probe-task", null));
  await sleep(4000);
  console.log(
    JSON.stringify({
      label,
      regions: await page.evaluate(() =>
        [...document.querySelectorAll('[role="region"][aria-label]')]
          .map((e) => e.getAttribute("aria-label"))
          .filter((l) => l.includes(":")),
      ),
    }),
  );
  cleanup();
  process.exit(0);
}
// --probe-rows: mounted timeline rows vs rows in view, and row heights, per test chat.
if (argv.includes("--probe-rows")) {
  for (const [k, id] of threads) {
    await openThread(id);
    await sleep(1500);
    console.log(
      JSON.stringify({
        k,
        ...(await page.evaluate(() => {
          const rows = [...document.querySelectorAll("[data-timeline-row-id]")];
          const vh = innerHeight;
          const hs = rows.map((r) => r.getBoundingClientRect());
          const inView = hs.filter((r) => r.bottom > 0 && r.top < vh).length;
          const heights = hs.map((r) => Math.round(r.height)).sort((a, b) => a - b);
          return {
            mounted: rows.length,
            inView,
            medianH: heights[heights.length >> 1],
            meanH: Math.round(heights.reduce((a, b) => a + b, 0) / heights.length),
            nodes: document.querySelectorAll("*").length,
          };
        })),
      }),
    );
  }
  cleanup();
  process.exit(0);
}
// --probe-order: does the sidebar row order or row set change when a chat opens?
if (argv.includes("--probe-order")) {
  const order = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[data-thread-item]")].map((e) =>
        e.getAttribute("data-thread-item"),
      ),
    );
  let prev = await order();
  for (const [k, id] of [...threads, ...threads]) {
    await openThread(id);
    await sleep(1200);
    const next = await order();
    const moved = next.filter((x, i) => prev[i] !== x).length;
    const added = next.filter((x) => !prev.includes(x)).length;
    console.log(
      JSON.stringify({
        k,
        rows: next.length,
        moved,
        added,
        removed: prev.filter((x) => !next.includes(x)).length,
        firstDiff: next.findIndex((x, i) => prev[i] !== x),
      }),
    );
    prev = next;
  }
  cleanup();
  process.exit(0);
}
if (argv.includes("--react-renders")) {
  for (const [, id] of threads) await openThread(id); // warm
  await page.evaluate(
    () => ((window.__rr.on = true), (window.__rr.commits = 0), window.__rr.renders.clear()),
  );
  for (let c = 0; c < 2; c++)
    for (const [, id] of threads) (await openThread(id), await sleep(400));
  if (argv.includes("--rr-click")) {
    // Real clicks on visible sidebar rows instead of history navigation.
    const rows = page.locator("[data-thread-item]");
    const clickRow = async (n) => {
      const b = await rows.nth(n).boundingBox();
      if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    };
    await clickRow(1);
    await sleep(1000);
    await page.evaluate(
      () => ((window.__rr.commits = 0), window.__rr.renders.clear(), window.__rr.memoMiss.clear()),
    );
    for (let i = 0; i < 12; i++) (await clickRow(1 + (i % 6)), await sleep(900));
    await page.evaluate(() => ((window.__rr.seq = []), (window.__rr.t0 = performance.now())));
    await clickRow(3);
    await sleep(1500);
    const rr = await page.evaluate(() => ({
      commits: window.__rr.commits,
      seq: window.__rr.seq,
      memoMiss: [...window.__rr.memoMiss].sort((a, b) => b[1] - a[1]).slice(0, 40),
      renders: [...window.__rr.renders].sort((a, b) => b[1] - a[1]).slice(0, 60),
    }));
    console.log(JSON.stringify({ label, switches: 12, ...rr }));
    cleanup();
    process.exit(0);
  }
  // One switch with the commit sequence: time (ms after navigation), fibers rendered, top names.
  await openThread(threads[0][1]);
  await sleep(800);
  await page.evaluate(() => ((window.__rr.seq = []), (window.__rr.t0 = performance.now())));
  await openThread(meta.threadIds.largest);
  await sleep(1500);
  const rr = await page.evaluate(() => ({
    commits: window.__rr.commits,
    seq: window.__rr.seq,
    memoMiss: [...window.__rr.memoMiss].sort((a, b) => b[1] - a[1]).slice(0, 40),
    renders: [...window.__rr.renders].sort((a, b) => b[1] - a[1]).slice(0, 60),
  }));
  console.log(JSON.stringify({ label, switches: threads.length * 2, ...rr }));
  cleanup();
  process.exit(0);
}
// --idle: sit on a chat with no input and profile 6 s. Busy time here competes with every click.
if (argv.includes("--idle")) {
  const res = {};
  for (const k of ["p40", "largest"]) {
    await openThread(meta.threadIds[k]);
    await sleep(3000);
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
    await cdp.send("Profiler.start");
    await takeLongTasks();
    if (traceOut)
      await browser.startTracing(page, {
        path: `${traceOut}.idle-${k}.json`,
        categories: [
          "devtools.timeline",
          "disabled-by-default-devtools.timeline",
          "disabled-by-default-devtools.timeline.stack",
          "blink.animations",
          "disabled-by-default-devtools.timeline.frame",
        ],
      });
    await sleep(Number(flag("--idle-ms", "6000")));
    if (traceOut) await browser.stopTracing();
    const { profile } = await cdp.send("Profiler.stop");
    if (profileOut)
      NodeFS.writeFileSync(`${profileOut}.idle-${k}.cpuprofile`, JSON.stringify(profile));
    let total = 0,
      idle = 0;
    const idleIds = new Set(
      profile.nodes.filter((n) => n.callFrame.functionName === "(idle)").map((n) => n.id),
    );
    profile.samples.forEach(
      (s, i) => (
        (total += profile.timeDeltas[i]),
        idleIds.has(s) && (idle += profile.timeDeltas[i])
      ),
    );
    {
      const lt = await takeLongTasks();
      res[k] = {
        busyMs: Math.round((total - idle) / 1000),
        totalMs: Math.round(total / 1000),
        longTasks: lt.length,
        longTaskMs: lt.map((x) => Math.round(x)),
      };
    }
  }
  console.log(JSON.stringify({ label, idle: res }));
  cleanup();
  process.exit(0);
}
// --probe-help: print the Help button box with the details panel closed, inline, then popover width.
if (argv.includes("--probe-help")) {
  const probe = () =>
    page.evaluate(() => {
      let h = document.querySelector("#probe-help");
      if (!h) {
        h = document.createElement("button");
        h.id = "probe-help";
        h.className = "leo-help";
        document.body.append(h);
      }
      const cs = h && getComputedStyle(h);
      return {
        rootAttrs: [...document.documentElement.attributes]
          .map((x) => x.name)
          .filter((n) => n.startsWith("data-thread-details")),
        panel:
          document
            .querySelector("[data-thread-details-panel]")
            ?.getAttribute("data-thread-details-panel") ?? null,
        bottom: cs?.bottom,
        visibility: cs?.visibility,
        rectBottom: h && Math.round(h.getBoundingClientRect().bottom),
      };
    });
  await openThread(meta.threadIds.p40);
  await sleep(500);
  const out = { closed: await probe() };
  const btn = page.locator('[aria-label*="details" i]').first();
  if (await btn.count()) {
    await btn.click();
    await sleep(500);
    out.afterToggle = await probe();
    await page.setViewportSize({ width: 820, height: 900 });
    await sleep(500);
    out.narrow = await probe();
  }
  console.log(JSON.stringify(out));
  cleanup();
  process.exit(0);
}
const sw = Object.fromEntries(threads.map(([k]) => [k, []]));
const heap = [];
// Longest task inside each timed switch (0 when none). Its p90 is steadier than one max over all switches.
const perSwitch = [];
const cold = []; // first open of each thread in this page (cycle 0)
const switchLong = [];
for (let c = 0; c <= cycles; c++) {
  if (c === 1) await startProf();
  if (c === 1 && flag("--alloc", null)) {
    await cdp.send("HeapProfiler.enable");
    await cdp.send("HeapProfiler.startSampling", { samplingInterval: 16384 });
  }
  if (c === 1 && traceOut)
    await browser.startTracing(page, {
      path: traceOut,
      categories: [
        "devtools.timeline",
        "disabled-by-default-devtools.timeline",
        "disabled-by-default-devtools.timeline.stack",
        "blink.user_timing",
        "v8.execute",
        ...(argv.includes("--selector-stats") ? ["disabled-by-default-blink.debug"] : []),
        ...(argv.includes("--invalidation")
          ? ["disabled-by-default-devtools.timeline.invalidationTracking"]
          : []),
      ],
    });
  for (const [k, id] of threads) {
    await takeLongTasks();
    const ms = await openThread(id);
    await sleep(300);
    const lt = await takeLongTasks();
    if (c === 0) cold.push({ k, ms: Math.round(ms), lt: Math.max(0, ...lt) });
    if (c > 0) {
      sw[k].push(ms);
      perSwitch.push(Math.max(0, ...lt));
      switchLong.push(...lt);
    }
  }
  if (c === cycles) await stopProf("switch");
  if (c === cycles && flag("--alloc", null)) {
    const { profile } = await cdp.send("HeapProfiler.stopSampling");
    NodeFS.writeFileSync(flag("--alloc", null), JSON.stringify(profile));
  }
  if (c === 1 && traceOut) await browser.stopTracing();
  heap.push(await metrics());
}

// 2a. Settle: long tasks in the 2 s after each switch (late data and re-renders hit scrolling here).
const settle = { sum: [], max: [] };
for (let c = 0; c < 2; c++)
  for (const [, id] of threads) {
    await takeLongTasks();
    await openThread(id);
    await sleep(2000);
    const lt = await takeLongTasks();
    settle.sum.push(lt.reduce((a, b) => a + b, 0));
    settle.max.push(Math.max(0, ...lt));
  }

// 2b. Real sidebar clicks: click visible sidebar rows in turn. clickPaint = click to next frame painted
// (what the eye sees first), clickReady = click to timeline rows shown with no loading marker.
const sidebarClick = { paint: [], ready: [], long: [], activeAtPaint: 0, navigations: 0 };
const rowCount = await page.locator("[data-thread-item]").count();
await startProf();
const traceClick = flag("--trace-click", null);
if (traceClick)
  await browser.startTracing(page, {
    path: traceClick,
    categories: [
      "devtools.timeline",
      "disabled-by-default-devtools.timeline",
      "disabled-by-default-devtools.timeline.stack",
    ],
  });
for (let r = 0; r < Math.min(rowCount, 8) * 3; r++) {
  const row = page.locator("[data-thread-item]").nth(r % Math.min(rowCount, 8));
  const box = await row.boundingBox();
  if (!box) continue;
  await takeLongTasks();
  await page.evaluate(() => {
    window.__clk = { t: 0, paint: 0, ready: 0, activeAtPaint: null };
    addEventListener(
      "pointerdown",
      (event) => {
        const row = event.target.closest?.("[data-thread-item]");
        const c = window.__clk;
        // One poll at a time: a click that does not navigate must not keep polling into the next click.
        const gen = (window.__clkGen = (window.__clkGen ?? 0) + 1);
        c.t = performance.now();
        requestAnimationFrame(() =>
          setTimeout(() => {
            c.paint = performance.now() - c.t;
            // Does the picked row already look active in the first painted frame?
            c.activeAtPaint = row
              ? row.matches(".bg-sidebar-row-active") ||
                row.querySelector(".bg-sidebar-row-active") !== null
              : null;
          }, 0),
        );
        const start = location.pathname;
        const poll = () => {
          const ok =
            location.pathname !== start &&
            document.querySelectorAll("[data-timeline-row-id]").length > 0 &&
            !document.querySelector("[data-timeline-loading]");
          if (ok) c.ready = performance.now() - c.t;
          else if (window.__clkGen === gen && performance.now() - c.t < 5_000)
            requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      },
      { once: true, capture: true },
    );
  });
  const before = page.url();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction(() => window.__clk.paint > 0, null, { timeout: 30_000 });
  if (page.url() !== before) {
    await page
      .waitForFunction(() => window.__clk.ready > 0, null, { timeout: 30_000 })
      .catch(() => {});
  }
  await sleep(300);
  const c = await page.evaluate(() => window.__clk);
  // A click that never changes the URL: record what was on screen (dialogs, the row's state).
  await sleep(400);
  if (page.url() === before && r >= Math.min(rowCount, 8)) {
    const diag = await page.evaluate(
      (i) => ({
        dialogs: document.querySelectorAll('[role="dialog"],[role="alertdialog"]').length,
        rowActive:
          document
            .querySelectorAll("[data-thread-item]")
            [i]?.querySelector(".bg-sidebar-row-active") != null,
        top: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.outerHTML.slice(0, 120),
      }),
      r % Math.min(rowCount, 8),
    );
    sidebarClick.noNav = [...(sidebarClick.noNav ?? []), diag];
    if (sidebarClick.noNav.length === 1)
      await page.screenshot({ path: `${NodeOS.tmpdir()}/click-nonav-${label}.png` });
  }
  const lt = await takeLongTasks();
  if (r >= Math.min(rowCount, 8)) {
    sidebarClick.paint.push(c.paint);
    if (c.ready > 0)
      (sidebarClick.ready.push(c.ready),
        sidebarClick.navigations++,
        c.activeAtPaint && sidebarClick.activeAtPaint++);
    sidebarClick.long.push(Math.max(0, ...lt));
  }
}

await stopProf("click");
if (traceClick) await browser.stopTracing();
// 3. Long-thread scroll: largest thread, scroll the timeline top to bottom; long tasks during the scroll.
await openThread(meta.threadIds.largest);
const scroll = [];
const scrollLong = [];
for (let i = 0; i < 11; i++) {
  await takeLongTasks();
  const ms = await page.evaluate(async () => {
    const rootEl = document.querySelector("[data-timeline-root]");
    let el = rootEl;
    while (
      el &&
      !(el.scrollHeight > el.clientHeight + 10 && getComputedStyle(el).overflowY !== "visible")
    )
      el = el.parentElement;
    if (!el) return -1;
    el.scrollTop = 0;
    await new Promise((r) => setTimeout(r, 200));
    const t = performance.now();
    for (let n = 0; n < 400 && el.scrollTop + el.clientHeight < el.scrollHeight - 2; n++) {
      el.scrollTop += 1200;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return performance.now() - t;
  });
  const lt = await takeLongTasks();
  if (i > 0) {
    scroll.push(ms);
    scrollLong.push(Math.max(0, ...lt));
  }
}
// 3b. Wheel scroll: real wheel input on the largest thread; frame gaps over 20 ms = dropped frames.
const wheel = { frameP95: [], dropped: [], worstFrame: [] };
await startProf();
for (let i = 0; i < 4; i++) {
  const lane = page.locator("[data-timeline-root]").first();
  const b = await lane.boundingBox();
  await page.mouse.move(b.x + b.width / 2, Math.min(b.y + 300, 700));
  await page.evaluate(() => {
    window.__fr = [];
    let last = performance.now();
    window.__frOn = true;
    const tick = (t) => {
      window.__fr.push(t - last);
      last = t;
      if (window.__frOn) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  for (let n = 0; n < 60; n++) {
    await page.mouse.wheel(0, i % 2 ? 400 : -400);
    await sleep(16);
  }
  const fr = await page.evaluate(() => {
    window.__frOn = false;
    return window.__fr.slice(2);
  });
  if (i > 0 && fr.length) {
    wheel.frameP95.push(pct(fr, 0.95));
    wheel.dropped.push(fr.filter((x) => x > 20).length);
    wheel.worstFrame.push(Math.max(...fr));
  }
}

await stopProf("wheel");
const allLong = [...switchLong, ...scrollLong];
const result = {
  label,
  root,
  at: new Date().toISOString(),
  appStart: stat(start),
  threadSwitch: Object.fromEntries(Object.entries(sw).map(([k, v]) => [k, stat(v)])),
  scroll: { ...stat(scroll), worstLongTaskPerRun: stat(scrollLong) },
  settle: { longTaskSum: stat(settle.sum), longTaskMax: stat(settle.max) },
  sidebarClick: {
    paint: stat(sidebarClick.paint),
    ready: stat(sidebarClick.ready.length ? sidebarClick.ready : [0]),
    longTask: stat(sidebarClick.long),
    activeAtFirstPaint: `${sidebarClick.activeAtPaint}/${sidebarClick.navigations}`,
    noNav: (sidebarClick.noNav ?? []).slice(0, 3),
  },
  wheel: {
    frameP95: stat(wheel.frameP95),
    dropped: stat(wheel.dropped),
    worstFrame: stat(wheel.worstFrame),
  },
  coldOpen: cold,
  perSwitchLongTask: {
    ...stat(perSwitch),
    p90: +pct(perSwitch, 0.9).toFixed(0),
    sum: Math.round(perSwitch.reduce((a, b) => a + b, 0)),
  },
  longTasks: {
    switchCount: switchLong.length,
    switchMax: +Math.max(0, ...switchLong).toFixed(0),
    over200: allLong.filter((x) => x > 200).length,
  },
  heap: {
    first: heap[1],
    last: heap.at(-1),
    series: heap.map((h) => h.heapMb),
    nodes: heap.map((h) => h.nodes),
    listeners: heap.map((h) => h.listeners),
  },
  pageErrors: errors.slice(0, 5),
};
NodeFS.appendFileSync(out, JSON.stringify(result) + "\n");
console.log(JSON.stringify(result));
cleanup();
