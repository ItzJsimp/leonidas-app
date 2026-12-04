// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off globalConsole:off - a plain command-line script.
// Captures release-story screenshots from the dev web app, saved as WebP.
// Usage: node scripts/release-screenshots.ts <manifest.json> [--pairing-url <url>] [--out-dir <dir>]
import * as NodeFSP from "node:fs/promises";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

export const MAX_WEBP_BYTES = 2 * 1024 * 1024;
// Highest quality first. The first encode that fits the limit wins.
export const WEBP_QUALITIES = [0.92, 0.85, 0.78, 0.7, 0.6, 0.5, 0.4, 0.3];

const SCREEN_ID = /^[a-z0-9][a-z0-9-]*$/;
const REPO_ROOT = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");

export type Step = { readonly click: string } | { readonly waitFor: string };

export interface Screen {
  readonly id: string;
  readonly route: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly alt: string;
  readonly steps: readonly Step[];
}

export interface Manifest {
  readonly baseUrl: string;
  readonly outDir: string;
  readonly screens: readonly Screen[];
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} must be a non-empty string`);
  }
  return value;
}

function parseDimension(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function parseStep(value: unknown, label: string): Step {
  const step = asRecord(value, label);
  if ("click" in step && Object.keys(step).length === 1) {
    return { click: requireString(step.click, `${label}.click`) };
  }
  if ("waitFor" in step && Object.keys(step).length === 1) {
    return { waitFor: requireString(step.waitFor, `${label}.waitFor`) };
  }
  throw new Error(`${label} must have exactly one key: click or waitFor`);
}

// Validates a manifest. Throws on the first problem, naming the field.
export function parseManifest(input: unknown): Manifest {
  const root = asRecord(input, "manifest");
  const baseUrl = requireString(root.baseUrl, "baseUrl");
  if (!URL.canParse(baseUrl)) throw new Error("baseUrl must be a URL");
  const outDir = root.outDir === undefined ? "release-posts" : requireString(root.outDir, "outDir");
  if (!Array.isArray(root.screens) || root.screens.length === 0) {
    throw new Error("screens must be a non-empty array");
  }
  const seen = new Set<string>();
  const screens = root.screens.map((raw, index): Screen => {
    const label = `screens[${index}]`;
    const screen = asRecord(raw, label);
    const id = requireString(screen.id, `${label}.id`);
    if (!SCREEN_ID.test(id)) {
      throw new Error(`${label}.id must be lowercase letters, digits and hyphens: ${id}`);
    }
    if (seen.has(id)) {
      throw new Error(`duplicate screen id: ${id}`);
    }
    seen.add(id);
    const route = screen.route === undefined ? "/" : requireString(screen.route, `${label}.route`);
    if (!route.startsWith("/")) {
      throw new Error(`${label}.route must start with /`);
    }
    const viewport =
      screen.viewport === undefined
        ? { width: 1280, height: 800 }
        : asRecord(screen.viewport, `${label}.viewport`);
    const steps = screen.steps === undefined ? [] : screen.steps;
    if (!Array.isArray(steps)) {
      throw new Error(`${label}.steps must be an array`);
    }
    return {
      id,
      route,
      viewport: {
        width: parseDimension(viewport.width ?? 1280, `${label}.viewport.width`, 320, 3840),
        height: parseDimension(viewport.height ?? 800, `${label}.viewport.height`, 240, 2160),
      },
      alt: requireString(screen.alt, `${label}.alt`),
      steps: steps.map((step, stepIndex) => parseStep(step, `${label}.steps[${stepIndex}]`)),
    };
  });
  return { baseUrl, outDir, screens };
}

// Encodes at each quality until one fits. Throws if the lowest quality is still too big.
export async function chooseWebp(
  encodeAt: (quality: number) => Promise<Uint8Array>,
  maxBytes: number = MAX_WEBP_BYTES,
): Promise<{ quality: number; bytes: Uint8Array }> {
  let lastSize = 0;
  for (const quality of WEBP_QUALITIES) {
    const bytes = await encodeAt(quality);
    lastSize = bytes.byteLength;
    if (bytes.byteLength <= maxBytes) {
      return { quality, bytes };
    }
  }
  // shortcut: the screen is re-captured smaller by the author, no automatic resize, upgrade if screens routinely exceed the limit
  throw new Error(
    `WebP is ${lastSize} bytes even at quality ${WEBP_QUALITIES.at(-1)}; limit is ${maxBytes}. Use a smaller viewport.`,
  );
}

interface PageLike {
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  goto(url: string, options?: object): Promise<unknown>;
  click(selector: string): Promise<void>;
  waitForSelector(selector: string, options?: object): Promise<unknown>;
  screenshot(options?: object): Promise<Uint8Array>;
  evaluate(expression: string): Promise<unknown>;
  url(): string;
  close(): Promise<void>;
}

interface BrowserLike {
  newContext(options?: object): Promise<{ newPage(): Promise<PageLike>; close(): Promise<void> }>;
  close(): Promise<void>;
}

// Playwright comes from apps/web, so this script adds no dependency.
function loadChromium(): { launch(options?: object): Promise<BrowserLike> } {
  const webRequire = NodeModule.createRequire(NodePath.join(REPO_ROOT, "apps/web/package.json"));
  return (
    webRequire("playwright") as { chromium: { launch(options?: object): Promise<BrowserLike> } }
  ).chromium;
}

// Runs in the browser. Converts a PNG to WebP at one quality, returns base64.
function webpExpression(pngBase64: string, quality: number): string {
  return `(async () => {
    const img = new Image();
    img.src = "data:image/png;base64,${pngBase64}";
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    const url = canvas.toDataURL("image/webp", ${quality});
    if (!url.startsWith("data:image/webp")) throw new Error("This browser cannot encode WebP");
    return url.slice("data:image/webp;base64,".length);
  })()`;
}

// Pairing redirects a few times. Wait until the URL holds still for 2 s, or fail after 30 s.
async function waitForUrlToSettle(page: PageLike): Promise<void> {
  let last = "";
  let stableSince = Date.now();
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const current = page.url();
    if (current !== last) {
      last = current;
      stableSince = Date.now();
    } else if (Date.now() - stableSince >= 2_000) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`pairing page did not settle; last URL ${last}`);
}

function parseArgs(argv: readonly string[]) {
  let manifestPath: string | undefined;
  let pairingUrl: string | undefined;
  let outDir: string | undefined;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--pairing-url") pairingUrl = argv[++index];
    else if (arg === "--out-dir") outDir = argv[++index];
    else if (manifestPath === undefined) manifestPath = arg;
    else throw new Error(`unexpected argument: ${arg}`);
  }
  if (!manifestPath) {
    throw new Error(
      "usage: node scripts/release-screenshots.ts <manifest.json> [--pairing-url <url>] [--out-dir <dir>]",
    );
  }
  return { manifestPath, pairingUrl, outDir };
}

export async function main(argv: readonly string[]): Promise<void> {
  const started = Date.now();
  const args = parseArgs(argv);
  const manifest = parseManifest(
    JSON.parse(await NodeFSP.readFile(NodePath.resolve(args.manifestPath), "utf8")),
  );
  const outDir = NodePath.resolve(REPO_ROOT, args.outDir ?? manifest.outDir);
  await NodeFSP.mkdir(outDir, { recursive: true });

  // A fresh context keeps the run off the user's saved browser state.
  const browser = await loadChromium().launch({
    headless: true,
    channel: process.env.RELEASE_SHOTS_CHANNEL || undefined,
  });
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    const converter = await context.newPage();
    await converter.goto("about:blank");
    if (args.pairingUrl) {
      const pairing = await context.newPage();
      await pairing.goto(args.pairingUrl, { waitUntil: "load" });
      await waitForUrlToSettle(pairing);
      await pairing.close();
    }
    for (const screen of manifest.screens) {
      const page = await context.newPage();
      await page.setViewportSize(screen.viewport);
      await page.goto(new URL(screen.route, manifest.baseUrl).href, { waitUntil: "load" });
      for (const step of screen.steps) {
        if ("click" in step) await page.click(step.click);
        else await page.waitForSelector(step.waitFor, { state: "visible" });
      }
      const png = await page.screenshot({ type: "png" });
      await page.close();
      const { bytes } = await chooseWebp(async (quality) => {
        const base64 = (await converter.evaluate(
          webpExpression(Buffer.from(png).toString("base64"), quality),
        )) as string;
        return Buffer.from(base64, "base64");
      });
      const file = NodePath.join(outDir, `${screen.id}.webp`);
      await NodeFSP.writeFile(file, bytes);
      const shown = NodePath.relative(REPO_ROOT, file).split(NodePath.sep).join("/");
      console.log(`${shown}: ${screen.alt}`);
    }
    await context.close();
  } finally {
    await browser.close();
  }
  console.log(
    `Captured ${manifest.screens.length} screen(s) in ${((Date.now() - started) / 1000).toFixed(1)} s.`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === NodeURL.pathToFileURL(NodePath.resolve(process.argv[1])).href
) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
