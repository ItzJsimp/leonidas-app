// @effect-diagnostics nodeBuiltinImport:off - the test uses a real temp folder
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { Schema } from "effect";
import { InstructionFileReadInput } from "@t3tools/contracts";

import {
  listAlsoLoads,
  matchLineEndings,
  readInstructionFile,
  resolveInstructionFile,
  writeInstructionFile,
} from "./InstructionFiles.ts";

const scope = (driver: string, providerHome = "") => ({
  driver,
  workspaceRoot: NodePath.resolve("/work/app"),
  providerHome,
  homeDir: NodePath.resolve("/home/jake"),
});

describe("resolveInstructionFile", () => {
  it("maps Claude kinds to its three files", () => {
    const s = scope("claudeAgent");
    expect(resolveInstructionFile(s, "shared")?.path).toBe(
      NodePath.join(s.workspaceRoot, "CLAUDE.md"),
    );
    expect(resolveInstructionFile(s, "local")?.fileName).toBe("CLAUDE.local.md");
    expect(resolveInstructionFile(s, "personal")?.path).toBe(
      NodePath.join(s.homeDir, ".claude", "CLAUDE.md"),
    );
    expect(resolveInstructionFile(s, "personal")?.fileName).toBe("~/.claude/CLAUDE.md");
  });

  it("uses the config home of the provider instance", () => {
    const home = NodePath.resolve("/accounts/two");
    expect(resolveInstructionFile(scope("claudeAgent", home), "personal")?.path).toBe(
      NodePath.join(home, "CLAUDE.md"),
    );
    expect(resolveInstructionFile(scope("codex", home), "personal")?.path).toBe(
      NodePath.join(home, "AGENTS.md"),
    );
  });

  it("has no local file for Codex and no personal file for other providers", () => {
    expect(resolveInstructionFile(scope("codex"), "local")).toBeNull();
    expect(resolveInstructionFile(scope("codex"), "shared")?.fileName).toBe("AGENTS.md");
    expect(resolveInstructionFile(scope("cursor"), "personal")).toBeNull();
    expect(resolveInstructionFile(scope("cursor"), "shared")?.fileName).toBe("AGENTS.md");
  });

  it("takes no raw path: the input schema accepts only a kind", () => {
    const decode = Schema.decodeUnknownSync(InstructionFileReadInput);
    const base = { projectId: "p1", providerInstanceId: "claudeAgent" };
    expect(() => decode({ ...base, kind: "../../etc/passwd" })).toThrow();
    expect(() => decode({ ...base, kind: "C:/Windows/win.ini" })).toThrow();
    expect(decode({ ...base, kind: "local", path: "/etc/passwd" })).not.toHaveProperty("path");
  });
});

describe("files", () => {
  it("keeps CRLF, creates a missing file, reads a missing file as empty", async () => {
    const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "instr-"));
    try {
      const target = { path: NodePath.join(dir, "sub", "CLAUDE.md"), fileName: "CLAUDE.md" };
      expect(await readInstructionFile(target)).toEqual({ contents: "", exists: false });
      await writeInstructionFile(target, "a\nb");
      expect((await readInstructionFile(target)).contents).toBe("a\nb");
      await NodeFSP.writeFile(target.path, "x\r\ny", "utf8");
      await writeInstructionFile(target, "a\nb\nc");
      expect((await readInstructionFile(target)).contents).toBe("a\r\nb\r\nc");
      const s = { ...scope("claudeAgent"), workspaceRoot: NodePath.join(dir, "sub") };
      expect(await listAlsoLoads(s, "local")).toContain("CLAUDE.md");
    } finally {
      await NodeFSP.rm(dir, { recursive: true, force: true });
    }
  });

  it("matchLineEndings leaves LF files alone", () => {
    expect(matchLineEndings("a\nb", "x\r\ny")).toBe("x\ny");
  });
});
