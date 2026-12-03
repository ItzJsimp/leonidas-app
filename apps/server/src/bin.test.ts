import { describe, expect, it } from "vite-plus/test";
import { isServerCliFastPath } from "./bin.ts";

describe("isServerCliFastPath", () => {
  it("routes default, start, serve, and desktop bootstrap-fd launches to the server CLI", () => {
    expect(isServerCliFastPath(["node", "bin.mjs"])).toBe(true);
    expect(isServerCliFastPath(["node", "bin.mjs", "--bootstrap-fd", "3"])).toBe(true);
    expect(isServerCliFastPath(["node", "bin.mjs", "serve", "--port", "3773"])).toBe(true);
    expect(isServerCliFastPath(["node", "bin.mjs", "start", "--no-browser"])).toBe(true);
  });

  it("defers help, version, and non-server subcommands to the full CLI", () => {
    expect(isServerCliFastPath(["node", "bin.mjs", "--help"])).toBe(false);
    expect(isServerCliFastPath(["node", "bin.mjs", "-h"])).toBe(false);
    expect(isServerCliFastPath(["node", "bin.mjs", "--version"])).toBe(false);
    expect(isServerCliFastPath(["node", "bin.mjs", "-v"])).toBe(false);
    expect(isServerCliFastPath(["node", "bin.mjs", "serve", "--help"])).toBe(false);
    expect(isServerCliFastPath(["node", "bin.mjs", "doctor"])).toBe(false);
    expect(isServerCliFastPath(["node", "bin.mjs", "triage"])).toBe(false);
    expect(isServerCliFastPath(["node", "bin.mjs", "auth"])).toBe(false);
  });
});
