/**
 * Every ACP agent spawns `t3 acp-mcp-bridge` while opening its session, and terminal-fallback
 * agents run `t3 acp-mcp-call` per tool call, so their startup sits on first-message latency.
 * Server launches (`t3`, `t3 serve`, `t3 start`, and desktop `--bootstrap-fd`) also skip loading
 * unrelated CLI subcommands via ./binServer.ts; everything else defers to ./binCli.ts.
 */
// @effect-diagnostics nodeBuiltinImport:off -- Runs before Effect runtime initializes.
import * as NodeModule from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { isEntrypoint } from "./entrypoint.ts";

const FULL_CLI_FLAGS = new Set(["-h", "--help", "-v", "--version", "--completions", "--wizard"]);

export function isServerCliFastPath(argv: ReadonlyArray<string>): boolean {
  const args = argv.slice(2);
  if (args.some((arg) => FULL_CLI_FLAGS.has(arg))) {
    return false;
  }
  const command = args[0];
  return (
    command === undefined || command === "serve" || command === "start" || command.startsWith("-")
  );
}

function enableFallbackCompileCache(): void {
  try {
    // Only cache bundled JS entrypoints: unbundled .ts runs load thousands of
    // files whose synchronous flushCompileCache() stalls HTTP readiness on Windows.
    if (process.env.APPIMAGE || import.meta.url.endsWith(".ts")) {
      return;
    }
    if (typeof NodeModule.getCompileCacheDir === "function" && NodeModule.getCompileCacheDir()) {
      return;
    }
    const cacheRoot =
      // oxlint-disable-next-line t3code/no-global-process-runtime -- Runs before Effect runtime initializes.
      process.platform === "linux"
        ? process.env.XDG_CACHE_HOME || NodePath.join(NodeOS.homedir(), ".cache")
        : NodeOS.tmpdir();
    NodeModule.enableCompileCache(NodePath.join(cacheRoot, "t3code", "compile-cache-cli"));
  } catch {}
}

if (
  isEntrypoint({
    moduleUrl: import.meta.url,
    entryPath: process.argv[1],
    runtimeMain: import.meta.main,
  })
) {
  const command = process.argv[2];
  // Guard sockets before either dispatch path can load outbound-capable modules.
  const { ignoreMacosTypeOfServiceEinval } = await import("./outboundHttp.ts");
  ignoreMacosTypeOfServiceEinval();
  if (command === "acp-mcp-bridge" || command === "acp-mcp-call") {
    const { runAcpMcpCliFastPath } = await import("./mcp/AcpMcpStdioBridge.ts");
    await runAcpMcpCliFastPath(command, process.argv.slice(3));
  } else {
    enableFallbackCompileCache();
    // Before anything reads stdin: the desktop app's Windows launcher starts
    // the CLI without one. Never for the fast paths, whose stdin is a pipe.
    const { attachConsoleStdin } = await import("./cli/consoleStdin.ts");
    attachConsoleStdin();
    if (isServerCliFastPath(process.argv)) {
      const { runServerCli } = await import("./binServer.ts");
      runServerCli();
    } else {
      const { runCli } = await import("./binCli.ts");
      runCli();
    }
  }
}
