// @effect-diagnostics nodeBuiltinImport:off globalDate:off - the test builds a throwaway folder.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "@effect/vitest";

import {
  HANDOFF_BRIEF_PROMPT,
  HANDOFF_FIRST_TURN_TEXT,
  handoffDocSlug,
  splitBriefReply,
  writeHandoffDoc,
} from "./ThreadHandoff.ts";

describe("splitBriefReply", () => {
  it("splits at the exact deep-notes heading", () => {
    const { brief, deepNotes } = splitBriefReply(
      "## Goal\nShip it.\n\n## Deep notes\nWe tried X; it failed because Y.\n",
    );
    expect(brief).toBe("## Goal\nShip it.");
    expect(deepNotes).toBe("We tried X; it failed because Y.");
  });

  it("keeps a reply without the heading whole, and ignores a heading inside a line", () => {
    expect(splitBriefReply("## Goal\nSee ## Deep notes later")).toEqual({
      brief: "## Goal\nSee ## Deep notes later",
      deepNotes: null,
    });
    expect(splitBriefReply("## Goal\nx\n## Deep notes\n").deepNotes).toBeNull();
  });

  it("asks for the section and names the recall tool", () => {
    expect(HANDOFF_BRIEF_PROMPT).toContain("\n## Deep notes".slice(1));
    expect(HANDOFF_FIRST_TURN_TEXT).toContain("leo_thread_log_search");
  });
});

describe("writeHandoffDoc", () => {
  it("writes the brief under handoff-docs with a date and title slug", async () => {
    const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "aios-"));
    try {
      const file = await writeHandoffDoc({
        aiosRoot: root,
        title: "Fix the Login Bug!",
        brief: "## Goal\nShip.\n",
        now: new Date(2026, 11, 18, 10),
      });
      expect(file).toBe(NodePath.join(root, "handoff-docs", "2026-12-18-fix-the-login-bug.md"));
      expect(await NodeFSP.readFile(file, "utf8")).toBe("## Goal\nShip.\n");
      expect(handoffDocSlug("   ")).toBe("chat");
    } finally {
      await NodeFSP.rm(root, { recursive: true, force: true });
    }
  });

  it("rejects when the folder cannot be created, so the caller can log it", async () => {
    const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "aios-"));
    try {
      const blocker = NodePath.join(root, "file");
      await NodeFSP.writeFile(blocker, "x");
      await expect(
        writeHandoffDoc({ aiosRoot: blocker, title: "t", brief: "b", now: new Date() }),
      ).rejects.toThrow();
    } finally {
      await NodeFSP.rm(root, { recursive: true, force: true });
    }
  });
});
