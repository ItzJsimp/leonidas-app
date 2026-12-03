// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

export const DEFAULT_STARTUP_BUDGET = {
  roots: [
    "index.html",
    "src/routes/_chat.tsx?tsr-split=component",
    "src/routes/_chat.index.tsx?tsr-split=component",
  ],
  maxJsChunks: 28,
  maxJsBrotliBytes: 1_520 * 1024,
  maxJsRawBytes: 6_000 * 1024,
  forbiddenChunkPatterns: [
    /katex/i,
    /ChatMarkdown/i,
    /lucideIconByName/i,
    /PdfViewer/i,
    /heic-to/i,
    /ScribePage/i,
    /MessagesTimeline/i,
    /DeferredRootHosts/i,
  ],
  forbiddenSourcePatterns: [
    /node_modules\/(?:.*\/)?katex\//i,
    /node_modules\/(?:.*\/)?@clerk\//i,
    /node_modules\/(?:.*\/)?@pierre\/diffs\//i,
    /node_modules\/(?:.*\/)?@pierre\/trees\//i,
    /node_modules\/(?:.*\/)?pdfjs-dist\//i,
    /node_modules\/(?:.*\/)?heic-to\//i,
    /src\/components\/ChatMarkdown\.tsx$/i,
    /src\/lib\/lucideIconByName\.ts$/i,
  ],
};

function collectStartupManifestKeys(manifest, roots) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const key = queue.pop();
    if (!key || seen.has(key)) continue;
    const entry = manifest[key];
    if (!entry) continue;
    seen.add(key);
    for (const importedKey of entry.imports ?? []) {
      if (!seen.has(importedKey)) {
        queue.push(importedKey);
      }
    }
  }
  return seen;
}

export function evaluateStartupBudget(distDir, budget = DEFAULT_STARTUP_BUDGET) {
  const manifestPath = NodePath.join(distDir, ".vite", "manifest.json");
  if (!NodeFS.existsSync(manifestPath)) {
    return {
      ok: false,
      jsChunks: [],
      totalRawBytes: 0,
      totalBrotliBytes: 0,
      violations: [
        `Missing build manifest at ${manifestPath}. Run "vp run build" in apps/web first.`,
      ],
    };
  }

  const manifest = JSON.parse(NodeFS.readFileSync(manifestPath, "utf8"));
  const violations = [];
  for (const root of budget.roots) {
    if (!manifest[root]) {
      violations.push(`Expected startup manifest entry is missing: ${root}`);
    }
  }

  const keys = collectStartupManifestKeys(manifest, budget.roots);
  const jsChunks = [];
  let totalRawBytes = 0;
  let totalBrotliBytes = 0;

  for (const key of keys) {
    const file = manifest[key]?.file;
    if (typeof file !== "string" || !file.endsWith(".js")) continue;
    const absPath = NodePath.join(distDir, file);
    if (!NodeFS.existsSync(absPath)) {
      violations.push(`Missing built chunk file: ${file}`);
      continue;
    }
    const rawBytes = NodeFS.statSync(absPath).size;
    const brPath = `${absPath}.br`;
    const brotliBytes = NodeFS.existsSync(brPath) ? NodeFS.statSync(brPath).size : rawBytes;
    totalRawBytes += rawBytes;
    totalBrotliBytes += brotliBytes;
    jsChunks.push({ key, file, rawBytes, brotliBytes });

    for (const pattern of budget.forbiddenChunkPatterns) {
      if (pattern.test(file)) {
        violations.push(`Forbidden lazy chunk reached startup graph: ${file} (matched ${pattern})`);
      }
    }

    const mapPath = `${absPath}.map`;
    if (NodeFS.existsSync(mapPath)) {
      const map = JSON.parse(NodeFS.readFileSync(mapPath, "utf8"));
      const sources = Array.isArray(map.sources) ? map.sources : [];
      for (const pattern of budget.forbiddenSourcePatterns) {
        const hit = sources.find(
          (src) => typeof src === "string" && pattern.test(src.replaceAll("\\", "/")),
        );
        if (hit) {
          violations.push(`Forbidden lazy source reached startup chunk ${file}: ${hit}`);
        }
      }
    }
  }

  jsChunks.sort((a, b) => b.brotliBytes - a.brotliBytes);

  if (jsChunks.length > budget.maxJsChunks) {
    violations.push(
      `Startup JS chunk count ${jsChunks.length} exceeds budget of ${budget.maxJsChunks}.`,
    );
  }
  if (totalBrotliBytes > budget.maxJsBrotliBytes) {
    violations.push(
      `Startup JS brotli size ${(totalBrotliBytes / 1024).toFixed(1)} KB exceeds budget of ${(budget.maxJsBrotliBytes / 1024).toFixed(1)} KB.`,
    );
  }
  if (totalRawBytes > budget.maxJsRawBytes) {
    violations.push(
      `Startup JS raw size ${(totalRawBytes / 1024).toFixed(1)} KB exceeds budget of ${(budget.maxJsRawBytes / 1024).toFixed(1)} KB.`,
    );
  }

  return {
    ok: violations.length === 0,
    jsChunks,
    totalRawBytes,
    totalBrotliBytes,
    violations,
  };
}

const isMain =
  process.argv[1] !== undefined &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url);

if (isMain) {
  const defaultDist = NodePath.resolve(
    NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)),
    "../dist",
  );
  const distDir = process.argv[2] ? NodePath.resolve(process.argv[2]) : defaultDist;
  const result = evaluateStartupBudget(distDir);
  process.stdout.write(
    `Startup JS budget: ${result.jsChunks.length}/${DEFAULT_STARTUP_BUDGET.maxJsChunks} chunks, ${(result.totalBrotliBytes / 1024).toFixed(1)}/${(DEFAULT_STARTUP_BUDGET.maxJsBrotliBytes / 1024).toFixed(1)} KB brotli, ${(result.totalRawBytes / 1024).toFixed(1)}/${(DEFAULT_STARTUP_BUDGET.maxJsRawBytes / 1024).toFixed(1)} KB raw\n`,
  );
  if (!result.ok) {
    for (const violation of result.violations) {
      console.error(`FAIL: ${violation}`);
    }
    process.exit(1);
  }
  process.stdout.write("PASS: First-paint startup bundle is within budget.\n");
}
