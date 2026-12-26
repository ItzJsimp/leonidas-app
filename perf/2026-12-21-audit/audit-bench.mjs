// Renderer jank audit bench. Boots this checkout's server on a copy of the DB, drives the built web app in headed Chrome.
//   node audit-bench.mjs --root <checkout> --home <dir holding userdata/statev2.sqlite> --fixture <dir with fixture.json>
//        --surface scroll|sidebar|tabs|typing|idle --runs 3 [--react-renders] [--vsync] [--trace <file>] --out <jsonl>
//        [--dist <built web app> --label <name>] to A/B two builds with one server checkout
// Per run: frame time p50/p95 (rAF gaps), longest task, long tasks over 50 ms, Chrome layout and style counters.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeNet from "node:net";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const argv = process.argv.slice(2);
const flag = (n, d) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : d);
const root = NodePath.resolve(flag("--root", "."));
const home = NodePath.resolve(flag("--home"));
const fixture = JSON.parse(
  NodeFS.readFileSync(NodePath.join(flag("--fixture"), "fixture.json"), "utf8"),
);
const surface = flag("--surface", "scroll");
const runs = Number(flag("--runs", "3"));
const out = NodePath.resolve(flag("--out", "audit.jsonl"));
const traceOut = flag("--trace", null);
const profileOut = flag("--profile", null);
const reactRenders = argv.includes("--react-renders");
const pw = await import(
  NodeURL.pathToFileURL(
    NodePath.join(
      root,
      "node_modules/.pnpm/playwright-core@1.60.0/node_modules/playwright-core/index.mjs",
    ),
  ).href
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) =>
  xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] : 0;

const env = {
  ...process.env,
  T3CODE_HOME: home,
  T3CODE_NO_BROWSER: "1",
  ELECTRON_RUN_AS_NODE: "1",
  LEONIDAS_SCRIBE_ENGINE_BIN: "",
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
server.stdout.on("data", (d) => (log = (log + d).slice(-3000)));
server.stderr.on("data", (d) => (log = (log + d).slice(-3000)));
let browser;
const cleanup = () => {
  browser?.close().catch(() => {});
  if (server.exitCode === null)
    NodeChildProcess.spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
    });
};
const fail = (why) => (
  console.error(`[audit] FAIL ${why}\n${log.slice(-1200)}`),
  cleanup(),
  process.exit(1)
);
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
if (!pairUrl) fail(`no pairing url ${cli.stdout.slice(0, 200)} ${cli.stderr.slice(0, 200)}`);

browser = await pw.chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: false,
  args: [
    "--window-position=200,100",
    "--window-size=1440,1000",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--disable-background-timer-throttling",
    // Uncapped frames split one update over several layouts. Use --vsync to count layouts as a real
    // screen shows them. It needs an uncovered window.
    ...(argv.includes("--vsync") ? [] : ["--disable-gpu-vsync", "--disable-frame-rate-limit"]),
    "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,AllowAggressiveThrottlingWithWebSocket",
  ],
});
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
await page.bringToFront();
process.on("uncaughtException", async (e) => {
  console.error(e);
  try {
    await page.screenshot({ path: "D:/lcw-jank/out/fail.png" });
    console.error((await page.innerText("body")).slice(0, 400), page.url());
  } catch {}
  cleanup();
  process.exit(1);
});
page.setDefaultTimeout(120_000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));

if (reactRenders)
  await page.addInitScript(() => {
    const w = window;
    w.__rr = { on: false, commits: 0, renders: new Map() };
    const nameOf = (f) => {
      const t = f.type;
      return t
        ? t.displayName ||
            t.name ||
            t.render?.displayName ||
            t.render?.name ||
            t.type?.displayName ||
            t.type?.name ||
            "(anon)"
        : null;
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
        const stack = [root.current];
        while (stack.length) {
          const f = stack.pop();
          const isComp = f.tag === 0 || f.tag === 1 || f.tag === 11 || f.tag === 14 || f.tag === 15;
          if (isComp && (f.alternate === null || (f.flags & 1) === 1)) {
            const n = nameOf(f);
            rr.renders.set(n, (rr.renders.get(n) ?? 0) + 1);
          }
          if (f.sibling) stack.push(f.sibling);
          if (f.child && (f.alternate === null || f.child !== f.alternate.child))
            stack.push(f.child);
        }
      },
    };
  });

await page.goto(pairUrl);
await page.waitForURL((u) => !u.pathname.startsWith("/pair"), { timeout: 120_000 });
const url = (p) => `${origin}/${p}`;
const threadUrl = (id) => `${origin}/${envId}/${encodeURIComponent(id)}`;
await page.goto(threadUrl(fixture.threadIds.p40));
await page.waitForSelector("[data-timeline-row-id]", { timeout: 120_000 });
// First-run questions open late, one after the other, and take the keys. Answer no to each.
for (let quiet = 0; quiet < 8;) {
  const no = page.locator('[role="dialog"], [role="alertdialog"]').getByRole("button", {
    name: /^(Decline|Not now|No thanks|Skip|Close)$/,
  });
  if (await no.count()) {
    await no.first().click();
    quiet = 0;
  } else quiet++;
  await sleep(500);
}

const nav = (to) =>
  page.evaluate((u) => {
    history.pushState({}, "", u);
    dispatchEvent(new PopStateEvent("popstate"));
  }, to);
const install = () =>
  page.evaluate(() => {
    window.__lt = [];
    window.__ev = [];
    if (!window.__ls) {
      window.__ls = { calls: 0, bytes: 0 };
      const o = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        window.__ls.calls++;
        window.__ls.bytes += String(v).length;
        return o.call(this, k, v);
      };
    }
    window.__ls.calls = 0;
    window.__ls.bytes = 0;
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => window.__lt.push(e.duration)),
    ).observe({ type: "longtask", buffered: true });
    try {
      new PerformanceObserver((l) =>
        l
          .getEntries()
          .forEach((e) =>
            window.__ev.push([e.name, e.duration, e.processingEnd - e.processingStart]),
          ),
      ).observe({ type: "event", durationThreshold: 16, buffered: true });
    } catch {}
  });
const frameStart = () =>
  page.evaluate(() => {
    window.__fr = [];
    window.__frOn = true;
    let last = performance.now();
    const tick = (t) => {
      window.__fr.push(t - last);
      last = t;
      if (window.__frOn) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
const frameStop = () =>
  page.evaluate(() => {
    window.__frOn = false;
    return window.__fr.slice(2);
  });
const counters = async () =>
  Object.fromEntries(
    (await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]),
  );
const rrOn = (on) =>
  page.evaluate((o) => {
    if (window.__rr) {
      window.__rr.on = o;
      if (o) {
        window.__rr.commits = 0;
        window.__rr.renders = new Map();
      }
    }
  }, on);
const rrTake = () =>
  page.evaluate(() =>
    window.__rr
      ? {
          commits: window.__rr.commits,
          renders: [...window.__rr.renders.values()].reduce((a, b) => a + b, 0),
          top: [...window.__rr.renders].sort((a, b) => b[1] - a[1]).slice(0, 40),
        }
      : null,
  );

// Run `body` under measurement. Returns one record.
async function measure(name, body) {
  await install();
  await sleep(500);
  const lt0 = await page.evaluate(() => window.__lt.splice(0));
  void lt0;
  const c0 = await counters();
  await rrOn(true);
  await frameStart();
  if (profileOut) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
    await cdp.send("Profiler.start");
  }
  const t0 = Date.now();
  const extra = await body();
  if (profileOut)
    NodeFS.writeFileSync(
      `${profileOut}.${name}.cpuprofile`,
      JSON.stringify((await cdp.send("Profiler.stop")).profile),
    );
  const wall = Date.now() - t0;
  const fr = await frameStop();
  await rrOn(false);
  const c1 = await counters();
  const lt = await page.evaluate(() => window.__lt.splice(0));
  const ev = await page.evaluate(() => window.__ev.splice(0));
  const d = (k) => +(c1[k] - c0[k]).toFixed(4);
  return {
    surface: name,
    vis: await page.evaluate(() => document.visibilityState),
    wallMs: wall,
    frames: fr.length,
    frameP50: +pct(fr, 0.5).toFixed(1),
    frameP95: +pct(fr, 0.95).toFixed(1),
    framesOver33: fr.filter((x) => x > 33).length,
    longestTask: +Math.max(0, ...lt).toFixed(0),
    tasksOver50: lt.filter((x) => x > 50).length,
    taskSumMs: +lt.reduce((a, b) => a + b, 0).toFixed(0),
    layoutCount: d("LayoutCount"),
    recalcStyleCount: d("RecalcStyleCount"),
    layoutMs: +(d("LayoutDuration") * 1000).toFixed(0),
    recalcStyleMs: +(d("RecalcStyleDuration") * 1000).toFixed(0),
    scriptMs: +(d("ScriptDuration") * 1000).toFixed(0),
    taskMs: +(d("TaskDuration") * 1000).toFixed(0),
    react: await rrTake(),
    localStorageWrites: await page.evaluate(() => ({ ...window.__ls })),
    eventSlow: ev.length
      ? {
          n: ev.length,
          max: +Math.max(...ev.map((e) => e[1])).toFixed(0),
          p95: +pct(
            ev.map((e) => e[1]),
            0.95,
          ).toFixed(0),
        }
      : null,
    ...extra,
  };
}

const timelineScroller = () =>
  `(() => { let el = document.querySelector("[data-timeline-root]"); while (el && !(el.scrollHeight > el.clientHeight + 10 && getComputedStyle(el).overflowY !== "visible")) el = el.parentElement; return el; })()`;

const surfaces = {
  // Jump-scroll in the largest chat: random jumps, one per two frames.
  async scroll() {
    await nav(threadUrl(fixture.threadIds.largest));
    await page.waitForSelector("[data-timeline-row-id]");
    // The long chat loads its history in pieces: wait until the scroll height stops growing.
    for (let i = 0, last = -1, same = 0; i < 90 && (same < 3 || last < 8000) && i < 60; i++) {
      await sleep(700);
      const h = await page.evaluate(
        `(() => { const el = ${timelineScroller()}; return el ? el.scrollHeight : 0; })()`,
      );
      same = h === last ? same + 1 : 0;
      last = h;
    }
    return measure("scroll", () =>
      page.evaluate(async (find) => {
        const el = eval(find);
        if (!el) return { err: "no scroller" };
        const h = el.scrollHeight - el.clientHeight;
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 40; i++) {
          el.scrollTop = Math.floor(rnd() * h);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }
        return {
          scrollHeight: el.scrollHeight,
          rowsMounted: document.querySelectorAll("[data-timeline-row-id]").length,
        };
      }, timelineScroller()),
    );
  },
  // Sidebar with the whole chat list: scroll it with the wheel, then hover rows.
  async sidebar() {
    await nav(url(`${envId}/${encodeURIComponent(fixture.threadIds.p40)}`));
    await sleep(1500);
    const rows = await page.locator("[data-thread-item]").count();
    const box = await page.locator("[data-thread-item]").first().boundingBox();
    return measure("sidebar", async () => {
      await page.mouse.move(box.x + box.width / 2, box.y + 40);
      for (let n = 0; n < 80; n++) {
        await page.mouse.wheel(0, n < 40 ? 500 : -500);
        await sleep(16);
      }
      for (let n = 0; n < 30; n++) {
        await page.mouse.move(box.x + box.width / 2, box.y + 20 + (n % 10) * 30);
        await sleep(16);
      }
      const dom = await page.evaluate(() => ({
        domNodes: document.getElementsByTagName("*").length,
        threadItemsMounted: document.querySelectorAll("[data-thread-item]").length,
      }));
      return { rowsAtStart: rows, ...dom };
    });
  },
  // Tab switches: Tasks, Command, Skills, each from a chat and back. One record per tab.
  async tabs() {
    const res = [];
    for (const [name, path] of [
      ["tasks", "tasks"],
      ["command", "command-center"],
      ["skills", "library"],
    ]) {
      await nav(threadUrl(fixture.threadIds.p40));
      await page.waitForSelector("[data-timeline-row-id]");
      await sleep(1500);
      res.push(
        await measure(`tab-${name}`, async () => {
          const t = Date.now();
          await nav(url(path));
          await page.waitForFunction((p) => location.pathname.endsWith(p), path);
          await sleep(2500); // settle: late data and second commits land here
          return {
            navMs: Date.now() - t,
            domNodes: await page.evaluate(() => document.getElementsByTagName("*").length),
          };
        }),
      );
    }
    return res;
  },
  // Typing 80 chars into the composer of a mid-size chat.
  async typing() {
    await nav(threadUrl(fixture.threadIds.p40));
    await page.waitForSelector("[data-timeline-row-id]");
    await sleep(2000);
    const ed = page
      .locator(
        '[data-testid="composer-editor"], [contenteditable="true"][role="textbox"], [contenteditable="true"]',
      )
      .first();
    await ed.focus();
    return measure("typing", async () => {
      await page.keyboard.type(
        "The quick brown fox jumps over the lazy dog, then types a second sentence here ok.",
        { delay: 30 },
      );
      await sleep(300);
      // A run where a dialog or another field took some keys does not compare: discard it.
      const typedChars = (await ed.innerText()).trim().length;
      const focus = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160));
      await page.keyboard.press("Control+A");
      await page.keyboard.press("Delete");
      return { typedChars, ...(typedChars === 82 ? {} : { focus }) };
    });
  },
  // Idle open chat for 15 s.
  async idle() {
    await nav(threadUrl(fixture.threadIds.p40));
    await page.waitForSelector("[data-timeline-row-id]");
    await sleep(2000);
    return measure("idle", async () => {
      await sleep(25000);
      return {};
    });
  },
};

if (traceOut)
  await browser.startTracing(page, {
    path: traceOut,
    categories: [
      "devtools.timeline",
      "disabled-by-default-devtools.timeline",
      "disabled-by-default-devtools.timeline.stack",
      "disabled-by-default-devtools.timeline.invalidationTracking",
      "v8.execute",
      "blink.user_timing",
    ],
  });
for (const [r, sf] of surface
  .split(",")
  .flatMap((n) => Array.from({ length: runs }, (_, r) => [r, n]))
  .sort((a, b) => 0)) {
  const rec = await surfaces[sf]();
  for (const x of [].concat(rec)) {
    const line = {
      at: new Date().toISOString(),
      run: r + 1,
      label: flag("--label", null),
      reactRenders,
      ...x,
      pageErrors: errors.slice(0, 3),
    };
    NodeFS.appendFileSync(out, JSON.stringify(line) + "\n");
    console.log(
      JSON.stringify({
        ...line,
        react: line.react && { commits: line.react.commits, renders: line.react.renders },
      }),
    );
  }
}
if (traceOut) await browser.stopTracing();
cleanup();
process.exit(0);
