// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off - CI script: packs the built server and client, then signs the archive.
// Usage: node scripts/build-delta-bundle.ts classify <base-ref>
//        node scripts/build-delta-bundle.ts build <version> <native-base> <out-dir>   (needs DELTA_SIGNING_KEY)
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { classifyChange, makeManifest } from "@t3tools/shared/deltaBundle";

const [command, ...args] = process.argv.slice(2);

if (command === "classify") {
  const base = args[0] ?? "HEAD~1";
  const changed = NodeChildProcess.execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], {
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
  console.log(classifyChange(changed));
} else if (command === "build") {
  const [version, nativeBase, outDir] = args;
  const privateKey = process.env.DELTA_SIGNING_KEY;
  if (!version || !nativeBase || !outDir)
    throw new Error("usage: build <version> <native-base> <out-dir>");
  if (!privateKey) throw new Error("DELTA_SIGNING_KEY is not set");
  const dist = "apps/server/dist";
  if (!NodeFS.existsSync(NodePath.join(dist, "client", "index.html"))) {
    throw new Error(`${dist}/client/index.html is missing: build the server first`);
  }
  NodeFS.mkdirSync(outDir, { recursive: true });
  const archive = NodePath.join(outDir, `leonidas-bundle-${version}.tar.gz`);
  // The archive holds apps/server/dist, the same tree the staged slot holds.
  NodeChildProcess.execFileSync("tar", ["-czf", archive, "apps/server/dist"], { stdio: "inherit" });
  const manifest = makeManifest(
    { version, nativeBase, bytes: NodeFS.readFileSync(archive) },
    privateKey,
  );
  NodeFS.writeFileSync(
    NodePath.join(outDir, "bundle-latest.json"),
    `${JSON.stringify({ ...manifest, file: NodePath.basename(archive) }, null, 2)}\n`,
  );
  console.log(`built ${archive} (${manifest.size} bytes)`);
} else {
  throw new Error("usage: classify <base-ref> | build <version> <native-base> <out-dir>");
}
