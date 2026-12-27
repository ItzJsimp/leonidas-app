// @effect-diagnostics nodeBuiltinImport:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeZlib from "node:zlib";

import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import compression from "compression";
import { defineProject, type TestProjectInlineConfiguration } from "vite-plus/test/config";
import "vite-plus/test/config";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig, type Connect, type Plugin } from "vite-plus";
import pkg from "./package.json" with { type: "json" };

import {
  DEV_PROXIED_ORIGIN_PRESERVING_PREFIXES,
  DEV_PROXIED_PATH_PREFIXES,
} from "@t3tools/shared/devProxy";

import {
  cacheTransform,
  contentKey,
  recordInputsPlugin,
} from "../../scripts/lib/local-build-cache";
import { loadRepoEnv } from "../../scripts/lib/public-config";
import { thirdPartyLicensesPlugin } from "../../scripts/lib/third-party-licenses";
import { KNOWN_FAILING_BROWSER_TESTS } from "./browserTestsKnownFailing";
import { E2E_BROWSER_PORT, E2E_SERVER_PORT } from "./test/e2e/config";
import { formatDevVersionLabel } from "./src/devVersionLabel";
import { tailwindPlugins } from "./vite/tailwind";

// Stage-LocalRuntime.ps1 sets this. A release build never does, so it always compiles every file.
const isLocalBuild = process.env.LEONIDAS_LOCAL_BUILD === "1";

const repoEnv = loadRepoEnv();
Object.assign(process.env, repoEnv);

// Single-origin dev is signalled positively, because it cannot be inferred
// from the absence of VITE_HTTP_URL/VITE_WS_URL: the runner deletes those keys
// but `loadRepoEnv` merges `.env`/`.env.local` *underneath* the process env, so
// a developer with either URL in their `.env` gets it back here. Baking it then
// pins the client to localhost and breaks every non-localhost origin — the
// exact failure single-origin mode exists to prevent, and an invisible one
// since the page still loads.
const isSingleOriginDev = process.env.T3CODE_SINGLE_ORIGIN_DEV === "1";

const port = Number(process.env.PORT ?? 5733);
const explicitHost = process.env.HOST?.trim();
const host = explicitHost || "localhost";
const configuredWsUrl = isSingleOriginDev ? undefined : process.env.VITE_WS_URL?.trim();
const configuredHttpUrl = isSingleOriginDev ? undefined : process.env.VITE_HTTP_URL?.trim();
const configuredRelayUrl = repoEnv.VITE_T3CODE_RELAY_URL?.trim() || "";
const configuredClerkPublishableKey = repoEnv.VITE_CLERK_PUBLISHABLE_KEY?.trim() || "";
const configuredClerkJwtTemplate = repoEnv.VITE_CLERK_JWT_TEMPLATE?.trim() || "";
const configuredClerkCliOAuthClientId = repoEnv.VITE_CLERK_CLI_OAUTH_CLIENT_ID?.trim() || "";
const configuredRelayTracingUrl = repoEnv.VITE_RELAY_OTLP_TRACES_URL?.trim() || "";
const configuredHostedAppChannel = process.env.VITE_HOSTED_APP_CHANNEL?.trim() || "";
const useReactCompiler =
  process.argv.includes("build") || process.env.LEONIDAS_DEV_REACT_COMPILER === "1";
const configuredAppVersion = process.env.APP_VERSION?.trim() || pkg.version;
// Dev copies run from a checkout whose package version is not the release number, so label them
// from git. Production builds already carry the exact release version and skip this.
const configuredVersionLabel = (() => {
  const explicit = process.env.LEONIDAS_VERSION_LABEL?.trim();
  if (explicit) return explicit;
  if (process.argv.includes("build")) return "";
  try {
    const describe = NodeChildProcess.execFileSync(
      "git",
      ["describe", "--tags", "--long", "--match", "v0.*"],
      {
        cwd: import.meta.dirname,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 5_000,
      },
    );
    return formatDevVersionLabel(describe) ?? "";
  } catch (error) {
    console.warn("[version-label] git describe failed, showing the package version:", error);
    return "";
  }
})();
const configuredHostedAppUrl = (() => {
  const explicitHostedAppUrl = process.env.VITE_HOSTED_APP_URL?.trim();
  if (explicitHostedAppUrl) {
    return explicitHostedAppUrl;
  }
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return undefined;
})();
const sourcemapEnv = process.env.T3CODE_WEB_SOURCEMAP?.trim().toLowerCase();

// Vite 8.1's experimental bundled dev mode: serves rolldown-bundled chunks in
// dev for much faster startup/reload on large module graphs, with HMR served
// as hot patches. Opt-in while experimental: T3CODE_BUNDLED_DEV=1 pnpm dev:web
// The dev runner defaults this on for --share runs (remote browsers pay a
// round trip per import level in unbundled dev); T3CODE_BUNDLED_DEV=0 opts out.
const bundledDevEnv = process.env.T3CODE_BUNDLED_DEV?.trim().toLowerCase();
const bundledDev = bundledDevEnv === "1" || bundledDevEnv === "true";

// Source maps cost a local build 2 seconds, and only DevTools reads them. T3CODE_WEB_SOURCEMAP=1 adds them.
const buildSourcemap: boolean | "hidden" =
  sourcemapEnv === "0" || sourcemapEnv === "false" || (isLocalBuild && !sourcemapEnv)
    ? false
    : sourcemapEnv === "hidden"
      ? "hidden"
      : true;

const unitTestProject = {
  extends: true,
  test: {
    name: "unit",
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["src/**/*.browser.test.{ts,tsx}", "src/**/*.e2e.test.{ts,tsx}"],
    // The web runtime suite exercises auth bootstrap, saved environments,
    // and websocket subscription lifecycles. Under the full monorepo test
    // run, those async tests can exceed Vitest's default 5s budget.
    hookTimeout: 15_000,
    testTimeout: 15_000,
    setupFiles: ["../../packages/shared/src/testing/longTempDir.ts"],
  },
} satisfies TestProjectInlineConfiguration;

// Renders real screens in headless Chromium. This is what catches a render loop or a crash on a
// screen before it ships. Run `playwright install --only-shell chromium` once on a new machine.
const browserTestProject = {
  extends: true,
  // Prebundle these up front; finding them mid-run makes Vite reload a test.
  optimizeDeps: { include: ["heic-to/next", "tiff"] },
  test: {
    name: "browser",
    include: ["src/**/*.browser.test.{ts,tsx}"],
    exclude: [...KNOWN_FAILING_BROWSER_TESTS, "**/node_modules/**"],
    hookTimeout: 30_000,
    testTimeout: 30_000,
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
} satisfies TestProjectInlineConfiguration;

// The real app against a real server on temporary state, with a replayed Codex turn.
// test/e2e/serverSetup.ts starts the server; the proxy makes it the page's own origin, as in dev.
const e2eTestProject = {
  extends: true,
  server: {
    proxy: Object.fromEntries(
      DEV_PROXIED_PATH_PREFIXES.map((prefix) => [
        prefix,
        {
          target: `http://localhost:${E2E_SERVER_PORT}/`,
          changeOrigin: !DEV_PROXIED_ORIGIN_PRESERVING_PREFIXES.has(prefix),
          ...(prefix === "/ws" || prefix === "/api" ? { ws: true } : {}),
        },
      ]),
    ),
  },
  test: {
    name: "e2e",
    include: ["src/**/*.e2e.test.{ts,tsx}"],
    globalSetup: ["./test/e2e/serverSetup.ts"],
    hookTimeout: 120_000,
    testTimeout: 180_000,
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
    api: { port: E2E_BROWSER_PORT, strictPort: true },
  },
} satisfies TestProjectInlineConfiguration;

function resolveDevProxyTarget(
  backendPort: string | undefined,
  wsUrl: string | undefined,
): string | undefined {
  // Browser dev is single-origin: the backend port is proxied through this
  // server so the app works from any origin (localhost, tailnet, LAN, phone).
  // T3CODE_PORT is set by scripts/dev-runner.ts for every non-desktop mode.
  const port = Number(backendPort?.trim());
  if (Number.isInteger(port) && port > 0) {
    return `http://localhost:${port}/`;
  }

  // dev:desktop still points the renderer straight at the backend, so fall
  // back to deriving the target from the explicit websocket URL.
  if (!wsUrl) {
    return undefined;
  }

  try {
    const url = new URL(wsUrl);
    if (url.protocol === "ws:") {
      url.protocol = "http:";
    } else if (url.protocol === "wss:") {
      url.protocol = "https:";
    }
    url.pathname = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}

const devProxyTarget = resolveDevProxyTarget(process.env.T3CODE_PORT, configuredWsUrl);

// Writes `<file>.br` (Brotli quality 11) next to every built script and stylesheet. The server sends it
// as is, so a phone downloads about 20% fewer bytes than the on-the-fly quality the server can afford.
function precompressBrotliPlugin(): Plugin {
  let outDir = "";
  return {
    name: "leonidas:precompress-brotli",
    apply: "build",
    configResolved(config) {
      outDir = `${config.root}/${config.build.outDir}/assets`;
    },
    // Not closeBundle: that also runs after a failed build and hides its error behind a missing folder.
    async writeBundle() {
      const names = (await NodeFSP.readdir(outDir)).filter((name) => /\.(js|css)$/.test(name));
      const brotli = NodeZlib.brotliCompress.bind(NodeZlib);
      const encode = (input: Buffer) =>
        new Promise<Buffer>((resolve, reject) =>
          brotli(
            input,
            { params: { [NodeZlib.constants.BROTLI_PARAM_QUALITY]: 11 } },
            (error, result) => (error ? reject(error) : resolve(result)),
          ),
        );
      // Four at a time keeps the encode on libuv's pool without starving the build.
      for (let at = 0; at < names.length; at += 4) {
        await Promise.all(
          names.slice(at, at + 4).map(async (name) => {
            const input = await NodeFSP.readFile(`${outDir}/${name}`);
            if (input.length < 1024) return;
            await NodeFSP.writeFile(`${outDir}/${name}.br`, await encode(input));
          }),
        );
      }
    },
  };
}

// Vite's dev server sends JS uncompressed. On localhost that is free; over a
// shared origin (tailnet, LAN) it is the whole cold-start: bundled dev serves
// one ~25 MB chunk, and a typical uplink moves that in about a minute while
// both machines sit idle. Compressing turns it into a few seconds of CPU.
// Brotli quality 5 keeps encode time in the hundreds of ms; the default
// (quality 11) would trade the transfer stall for an equally long encode stall.
function devCompressionPlugin(): Plugin {
  return {
    name: "t3code:dev-compression",
    apply: "serve",
    configureServer(server) {
      // compression() is typed against Express's req/res, which extend the
      // node http objects Connect actually passes — safe to narrow.
      server.middlewares.use(
        compression({
          // Proxied API and event-stream responses are small or streamed; buffering them stalls clients.
          filter: (req, res) =>
            !DEV_PROXIED_PATH_PREFIXES.some((prefix) => req.url?.startsWith(prefix)) &&
            compression.filter(req, res),
          brotli: { params: { [NodeZlib.constants.BROTLI_PARAM_QUALITY]: 5 } },
        }) as unknown as Connect.NextHandleFunction,
      );
    },
  };
}

// The always-on dev copy runs in an app window whose taskbar icon is the page favicon. Serving the
// green dev icon there keeps it apart from the real app (the shipped favicon is a blurry 48 px one).
function devIconPlugin(): Plugin {
  const icons: Record<string, string> = {
    "/favicon.ico": "leonidas-dev-green.ico",
    "/apple-touch-icon.png": "leonidas-dev-green-256.png",
  };
  return {
    name: "leonidas:dev-icon",
    apply: "serve",
    configureServer(server) {
      if (process.env.LEONIDAS_DEV_ICON !== "1") return;
      server.middlewares.use((req, res, next) => {
        const file = icons[req.url?.split("?")[0] ?? ""];
        if (!file) return next();
        res.setHeader("Content-Type", file.endsWith(".ico") ? "image/x-icon" : "image/png");
        res.setHeader("Cache-Control", "no-cache");
        res.end(NodeFS.readFileSync(new URL(`../../assets/dev/${file}`, import.meta.url)));
      });
    },
  };
}

// Vite rejects requests whose Host header isn't localhost, which blocks sharing
// a dev server over Tailscale/LAN. Tailnet names are safe to allow wholesale:
// the DNS is controlled by tailscale, so they can't be rebound by an attacker.
// Anything else (ngrok, a LAN IP alias) goes through the env var.
const configuredAllowedHosts = (process.env.T3CODE_DEV_ALLOWED_HOSTS ?? "")
  .split(",")
  .map((entry) => entry.trim())
  .filter((entry) => entry.length > 0);
const allowedHosts = [".ts.net", ...configuredAllowedHosts];

type StaticReachabilityCtx = {
  getModuleInfo(
    id: string,
  ): { readonly importers?: readonly string[]; readonly isEntry?: boolean } | null;
};

const LUCIDE_FULL_NAMESPACE_VIRTUAL_ID = "\0leonidas:lucide-react-full-namespace";

function collectUsedLucideIconsPlugin(usedIconFiles: Set<string>): Plugin {
  const exportToFile = new Map<string, string>();
  let lucideEsmDirPosix = "";
  let lucideEsmBarrelSource = "";
  return {
    name: "leonidas:collect-used-lucide-icons",
    apply: "build",
    enforce: "pre",
    buildStart() {
      exportToFile.clear();
      usedIconFiles.clear();
      lucideEsmDirPosix = "";
      lucideEsmBarrelSource = "";
      try {
        const req = NodeModule.createRequire(import.meta.url);
        const cjsEntry = req.resolve("lucide-react");
        const esmDir = NodePath.resolve(NodePath.dirname(cjsEntry), "../esm");
        const esmBarrel = NodePath.join(esmDir, "lucide-react.js");
        const source = NodeFS.readFileSync(esmBarrel, "utf8");
        lucideEsmDirPosix = esmDir.replaceAll("\\", "/");
        lucideEsmBarrelSource = source;
        const exportLinePattern = /export\s*\{([^}]+)\}\s*from\s*["']\.\/icons\/([^"']+)["']/g;
        for (const match of source.matchAll(exportLinePattern)) {
          const specifiers = match[1];
          const iconFile = match[2];
          if (!specifiers || !iconFile) continue;
          for (const part of specifiers.split(",")) {
            const asMatch = /\bas\s+([A-Za-z0-9_$]+)/.exec(part);
            const name = asMatch?.[1]?.trim();
            if (name) {
              exportToFile.set(name, iconFile);
            }
          }
        }
      } catch (error) {
        console.warn("[lucide-icons] failed to index lucide-react exports:", error);
      }
    },
    resolveId(source, importer) {
      if (
        source === "lucide-react" &&
        importer &&
        importer.replaceAll("\\", "/").endsWith("/src/lib/lucideIconByName.ts")
      ) {
        return LUCIDE_FULL_NAMESPACE_VIRTUAL_ID;
      }
      return null;
    },
    load(id) {
      if (id !== LUCIDE_FULL_NAMESPACE_VIRTUAL_ID || !lucideEsmDirPosix || !lucideEsmBarrelSource) {
        return null;
      }
      // Give lucideIconByName its own barrel module so its `import * as Lucide` does not retain
      // all 1,680 icons on the shared lucide-react barrel statically imported at startup.
      return lucideEsmBarrelSource.replaceAll("from './", `from '${lucideEsmDirPosix}/`);
    },
    transform(code, id) {
      const normalized = id.replaceAll("\\", "/");
      if (
        normalized.includes("/node_modules/lucide-react/") ||
        normalized.endsWith("/src/lib/lucideIconByName.ts") ||
        !code.includes("lucide-react")
      ) {
        return null;
      }
      const importPattern = /import\s*\{([^}]+)\}\s*from\s*["']lucide-react["']/g;
      for (const match of code.matchAll(importPattern)) {
        const specifiers = match[1];
        if (!specifiers) continue;
        for (const part of specifiers.split(",")) {
          const cleaned = part.replace(/^\s*type\s+/, "").trim();
          const importedName = cleaned.split(/\s+as\s+/)[0]?.trim();
          if (!importedName) continue;
          const iconFile = exportToFile.get(importedName);
          if (iconFile) {
            usedIconFiles.add(iconFile);
          }
        }
      }
      return null;
    },
  };
}

function stripUnusedMicromarkMathHtmlPlugin(): Plugin {
  return {
    name: "leonidas:strip-unused-micromark-math-html",
    load(id) {
      const normalized = id.replaceAll("\\", "/");
      if (
        normalized.endsWith("/micromark-extension-llm-math/dev/index.js") ||
        normalized.endsWith("/micromark-extension-llm-math/index.js")
      ) {
        return 'export { math } from "./lib/syntax.js";\n';
      }
      return null;
    },
  };
}

function createStartupReachabilityChecker(targets: readonly string[]) {
  const cache = new Map<string, boolean>();
  return (moduleId: string, ctx: StaticReachabilityCtx): boolean => {
    const cached = cache.get(moduleId);
    if (cached !== undefined) return cached;
    const seen = new Set<string>([moduleId]);
    const queue = [moduleId];
    while (queue.length > 0) {
      const current = queue.pop()!;
      const normalized = current.replaceAll("\\", "/");
      if (targets.some((suffix) => normalized.endsWith(suffix))) {
        cache.set(moduleId, true);
        return true;
      }
      const info = ctx.getModuleInfo(current);
      if (!info?.importers) continue;
      for (const importer of info.importers) {
        if (seen.has(importer)) continue;
        if (cache.get(importer) === true) {
          cache.set(moduleId, true);
          return true;
        }
        seen.add(importer);
        queue.push(importer);
      }
    }
    cache.set(moduleId, false);
    return false;
  };
}

/** React Compiler took 80% of a build. In a local build, a file with the same content reuses its last output. */
function reactCompilerPlugin() {
  const plugin = babel({
    // We need to be explicit about the parser options after moving to @vitejs/plugin-react v6.0.0
    // This is because the babel plugin only automatically parses typescript and jsx based on relative paths (e.g. "**/*.ts")
    // whereas the previous version of the plugin parsed all files with a .ts extension.
    // This is causing our packages/ directory to fail to parse, as they are not relative to the CWD.
    parserOpts: { plugins: ["typescript", "jsx"] },
    presets: [reactCompilerPreset()],
  });
  if (!isLocalBuild) return plugin;
  return cacheTransform(plugin, {
    file: NodeURL.fileURLToPath(
      new URL("./node_modules/.cache/leonidas/react-compiler.sqlite", import.meta.url),
    ),
    // The lockfile holds the version of each tool, and this file holds the plugin options.
    salt: contentKey([
      process.version,
      NodeFS.readFileSync(new URL("../../pnpm-lock.yaml", import.meta.url)),
      NodeFS.readFileSync(new URL("./vite.config.ts", import.meta.url)),
      NodeFS.readFileSync(new URL("../../scripts/lib/local-build-cache.ts", import.meta.url)),
    ]),
  });
}

export default defineConfig(() => {
  const usedLucideIconFiles = new Set<string>();
  const isMainStatic = createStartupReachabilityChecker([
    "/apps/web/src/main.tsx",
    "/apps/web/index.html",
  ]);
  const isChatStatic = createStartupReachabilityChecker([
    "/apps/web/src/routes/_chat.tsx",
    "/apps/web/src/routes/_chat.index.tsx",
    "/apps/web/src/components/ChatView.tsx",
  ]);
  const isStartupStatic = (id: string, ctx: StaticReachabilityCtx) =>
    isMainStatic(id, ctx) || isChatStatic(id, ctx);
  const isChunkableJs = (id: string) =>
    !id.startsWith("\0") &&
    !id.replaceAll("\\", "/").includes("node_modules/lucide-react/") &&
    !/\.(css|scss|less|svg|png|jpg|jpeg|webp|woff2?)(\?|$)/i.test(id);
  return {
    // One dependency cache per dev port. Agents run several Vite servers from one checkout, and
    // a shared cache lets them rewrite each other's optimized deps and stall mid-request.
    cacheDir: `node_modules/.vite-${port}`,
    assetsInclude: ["**/*.wasm"],
    plugins: [
      collectUsedLucideIconsPlugin(usedLucideIconFiles),
      stripUnusedMicromarkMathHtmlPlugin(),
      devCompressionPlugin(),
      // A local build stays on one computer, and the server compresses a file without a .br copy by itself.
      ...(isLocalBuild
        ? [recordInputsPlugin(NodeURL.fileURLToPath(new URL("../..", import.meta.url)))]
        : [precompressBrotliPlugin()]),
      devIconPlugin(),
      thirdPartyLicensesPlugin({
        bundleName: "web",
        configFile: new URL("../../third-party-licenses.config.json", import.meta.url),
        ...(isLocalBuild
          ? { cacheFile: new URL("./node_modules/.cache/leonidas/licenses.txt", import.meta.url) }
          : {}),
        packageManifests: [
          { bundle: "web", path: new URL("./package.json", import.meta.url) },
          { bundle: "server", path: new URL("../server/package.json", import.meta.url) },
          { bundle: "desktop", path: new URL("../desktop/package.json", import.meta.url) },
        ],
      }),
      // Route components load as split chunks so settings, pull-request, and
      // usage code stay out of the cold-start payload; the router prefetches
      // them on navigation intent (see getRouter's defaultPreload).
      tanstackRouter({ autoCodeSplitting: true }),
      react(),
      // React Compiler runs through Babel on every module, which blocks Vite's single thread for
      // tens of seconds on a cold start (ChatView alone is 1.5 MB). It is a build-time speedup, so
      // dev skips it. Set LEONIDAS_DEV_REACT_COMPILER=1 to test compiled output in dev.
      ...(useReactCompiler ? [reactCompilerPlugin()] : []),
      tailwindPlugins(bundledDev),
    ],
    optimizeDeps: {
      // A package that cannot be resolved here (for example @clerk/clerk-js, which pnpm keeps
      // out of this folder) leaves the dependency optimizer stuck on "bundling dependencies"
      // with no CPU use, so every prebundled module request hangs and the page never loads.
      // Skip what does not resolve; Vite then finds it on demand.
      include: [
        "@clerk/clerk-js",
        "@clerk/react/internal",
        "@pierre/diffs",
        "@pierre/diffs/edit",
        "@pierre/diffs/react",
        "@pierre/diffs/worker/worker.js",
        "effect/Array",
        "effect/Order",
        "react-dom/client",
      ].filter((id) => {
        try {
          import.meta.resolve(id);
          return true;
        } catch {
          return false;
        }
      }),
    },
    define: {
      // In dev mode, tell the web app where the WebSocket server lives
      "import.meta.env.VITE_WS_URL": JSON.stringify(configuredWsUrl ?? ""),
      // Pinned explicitly rather than left to Vite's automatic VITE_ exposure:
      // under single-origin dev this must stay empty even when a `.env`
      // supplies it, so the client falls back to window.location.origin.
      "import.meta.env.VITE_HTTP_URL": JSON.stringify(configuredHttpUrl ?? ""),
      "import.meta.env.VITE_T3CODE_RELAY_URL": JSON.stringify(configuredRelayUrl),
      "import.meta.env.VITE_CLERK_PUBLISHABLE_KEY": JSON.stringify(configuredClerkPublishableKey),
      "import.meta.env.VITE_CLERK_JWT_TEMPLATE": JSON.stringify(configuredClerkJwtTemplate),
      "import.meta.env.VITE_CLERK_CLI_OAUTH_CLIENT_ID": JSON.stringify(
        configuredClerkCliOAuthClientId,
      ),
      "import.meta.env.VITE_RELAY_OTLP_TRACES_URL": JSON.stringify(configuredRelayTracingUrl),
      "import.meta.env.VITE_HOSTED_APP_URL": JSON.stringify(configuredHostedAppUrl ?? ""),
      "import.meta.env.VITE_HOSTED_APP_CHANNEL": JSON.stringify(configuredHostedAppChannel),
      "import.meta.env.APP_VERSION": JSON.stringify(configuredAppVersion),
      "import.meta.env.LEONIDAS_VERSION_LABEL": JSON.stringify(configuredVersionLabel),
    },
    resolve: {
      tsconfigPaths: true,
      alias: {
        "@betteroffice/fonts-cjk": NodeURL.fileURLToPath(
          new URL("./src/components/files/office/fonts-cjk.ts", import.meta.url),
        ),
        // lucide@0.564.0 package.json points "module" at a missing path, causing fallback to its 534 KB CJS bundle.
        lucide: "lucide/dist/esm/lucide/src/lucide.js",
      },
      dedupe: ["react", "react-dom"],
    },
    experimental: {
      bundledDev,
    },
    server: {
      host,
      port,
      strictPort: true,
      allowedHosts,
      // Transform the whole module graph at server start instead of on the
      // first request. Without this, a cold worktree discovers and transforms
      // modules one import-level at a time while the browser waits — which
      // over a tailnet origin turns into minutes of waterfall.
      warmup: {
        clientFiles: ["./src/main.tsx"],
      },
      ...(devProxyTarget
        ? {
            // One entry per shared prefix; the server's dev catch-all 404s the
            // same list, so the two sides cannot drift. `/ws` is the app's own
            // socket and `/api` carries the device hub's stream sockets —
            // Vite's HMR socket is matched separately and exactly (path "/"
            // plus a vite-hmr subprotocol), so the upgrade handlers don't
            // collide.
            proxy: Object.fromEntries(
              DEV_PROXIED_PATH_PREFIXES.map((prefix) => [
                prefix,
                {
                  target: devProxyTarget,
                  changeOrigin: !DEV_PROXIED_ORIGIN_PRESERVING_PREFIXES.has(prefix),
                  ...(prefix === "/ws" || prefix === "/api" ? { ws: true } : {}),
                },
              ]),
            ),
          }
        : {}),
      // Electron's BrowserWindow needs the HMR socket pinned to an explicit
      // host to connect reliably; dev:desktop is the only mode that sets HOST.
      // Everywhere else, leaving this unset lets the client derive it from the
      // page origin, which is what makes HMR work over Tailscale/LAN instead of
      // failing an attempt against the wrong machine's localhost first.
      // (Vite 8 logs connection state via console.debug — enable "Verbose".)
      ...(explicitHost
        ? {
            hmr: {
              protocol: "ws",
              host: explicitHost,
              clientPort: port,
            },
          }
        : {}),
    },
    // @tailwindcss/vite only emits a CSS sourcemap when devSourcemap is on; without it
    // rolldown flags the transform as SOURCEMAP_BROKEN on every sourcemapped build.
    css: {
      devSourcemap: buildSourcemap !== false,
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      manifest: true,
      sourcemap: buildSourcemap,
      rolldownOptions: {
        output: {
          // The phone cold load fetched ~200 one-icon files (under 1 KB each); on slow 4G the request count, not the bytes, set the load time.
          codeSplitting: {
            groups: [
              {
                // Group only icons explicitly imported by app modules (plus tiny runtime helpers) so
                // the ~1,400 icons referenced solely through `import * as Lucide` stay lazy.
                name: (moduleId) => {
                  const normalized = moduleId.replaceAll("\\", "/");
                  const iconMatch = /node_modules\/lucide-react\/dist\/esm\/icons\/([^/]+)$/.exec(
                    normalized,
                  );
                  if (iconMatch?.[1]) {
                    if (iconMatch[1] === "index.js") return null;
                    if (usedLucideIconFiles.size === 0) return "lucide-icons";
                    return usedLucideIconFiles.has(iconMatch[1]) ? "lucide-icons" : null;
                  }
                  if (
                    /node_modules\/lucide-react\/dist\/esm\/(createLucideIcon|defaultAttributes|Icon)\.js$/.test(
                      normalized,
                    ) ||
                    normalized.includes("node_modules/lucide-react/dist/esm/shared/")
                  ) {
                    return "lucide-icons";
                  }
                  return null;
                },
                debugName: "lucide-icons",
                test: /node_modules[\\/]lucide-react[\\/]dist[\\/]esm[\\/]/,
                priority: 40,
              },
              {
                name: "react-vendor",
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 35,
              },
              {
                name: (moduleId, ctx) =>
                  isStartupStatic(moduleId, ctx) ? "tanstack-vendor" : null,
                debugName: "tanstack-vendor",
                test: /node_modules[\\/]@tanstack[\\/]/,
                priority: 30,
              },
              {
                name: (moduleId, ctx) => (isStartupStatic(moduleId, ctx) ? "base-ui-vendor" : null),
                debugName: "base-ui-vendor",
                test: /node_modules[\\/]@base-ui[\\/]/,
                priority: 28,
              },
              {
                name: (moduleId, ctx) => (isStartupStatic(moduleId, ctx) ? "effect-vendor" : null),
                debugName: "effect-vendor",
                test: /node_modules[\\/](effect|@effect)[\\/]/,
                priority: 25,
              },
              {
                // Collapse tiny shared modules statically reachable from main.tsx into one chunk
                // without pulling in any dynamically imported feature code.
                name: (moduleId, ctx) => {
                  if (!isChunkableJs(moduleId)) return null;
                  const info = ctx.getModuleInfo(moduleId);
                  if (info?.isEntry) return null;
                  const normalized = moduleId.replaceAll("\\", "/");
                  if (normalized.endsWith("/apps/web/src/main.tsx")) return null;
                  if (isMainStatic(moduleId, ctx)) return "app-core";
                  return null;
                },
                debugName: "app-core",
                priority: 10,
              },
              {
                // Collapse shared modules statically reachable from the chat shell / ChatView.
                name: (moduleId, ctx) => {
                  if (!isChunkableJs(moduleId)) return null;
                  const info = ctx.getModuleInfo(moduleId);
                  if (info?.isEntry) return null;
                  const normalized = moduleId.replaceAll("\\", "/");
                  if (
                    normalized.endsWith("/apps/web/src/routes/_chat.tsx") ||
                    normalized.endsWith("/apps/web/src/routes/_chat.index.tsx") ||
                    normalized.endsWith("/apps/web/src/components/ChatView.tsx")
                  ) {
                    return null;
                  }
                  if (isChatStatic(moduleId, ctx)) return "chat-core";
                  return null;
                },
                debugName: "chat-core",
                priority: 5,
              },
            ],
          },
        },
      },
    },
    worker: { format: "es" },
    test: {
      projects: [
        defineProject(unitTestProject),
        defineProject(browserTestProject),
        defineProject(e2eTestProject),
      ],
    },
  };
});
