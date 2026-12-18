// @effect-diagnostics nodeBuiltinImport:off - The scan reads source files with Node built-ins.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { expect, it } from "vite-plus/test";

const SRC = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");

function sources(dir: string): string[] {
  return NodeFS.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

// The old guidance tips (the 5 daily tips and the first-open model and effort tips) are gone.
// Their names must not come back. The saved AI level stays, so `AiLevel` is not listed here.
const OLD_TIP_NAMES = ["firstOpenTip", "FIRST_OPEN_TIP", "DAILY_TIPS", "guidanceTips", "dayTip"];

it("keeps no code path for the old guidance tips or first-open tips", () => {
  const found = sources(SRC).filter((file) => {
    const text = NodeFS.readFileSync(file, "utf8");
    return OLD_TIP_NAMES.some((name) => text.includes(name));
  });
  expect(found.map((file) => NodePath.relative(SRC, file))).toEqual([]);
});
