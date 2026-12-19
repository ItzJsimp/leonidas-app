import { describe, expect, it } from "vite-plus/test";

import {
  deriveHandoffSessions,
  foldBeforeNewestHandoff,
  formatBriefTokens,
  sessionPillLabel,
  splitBriefSections,
  usageSinceHandoff,
} from "./handoffSessions.logic";

const msg = (id: string) => ({ id, isBriefHandoff: false });
const handoff = (id: string) => ({ id, isBriefHandoff: true });

describe("deriveHandoffSessions", () => {
  it("has one session and no fold with zero handoffs", () => {
    const entries = [msg("a"), msg("b")];
    const sessions = deriveHandoffSessions(entries);
    expect(sessions.total).toBe(1);
    expect(sessions.newestHandoffIndex).toBe(-1);
    expect(foldBeforeNewestHandoff(entries, sessions, false)).toEqual({
      visible: entries,
      hiddenCount: 0,
    });
    expect(sessionPillLabel(sessions.total)).toBeNull();
  });

  it("numbers one handoff as session 2 of 2 and folds what came before", () => {
    const entries = [msg("a"), msg("b"), handoff("h1"), msg("c")];
    const sessions = deriveHandoffSessions(entries);
    expect(sessions.total).toBe(2);
    expect(sessions.sessionByHandoffId.get("h1")).toBe(2);
    const folded = foldBeforeNewestHandoff(entries, sessions, false);
    expect(folded.visible.map((entry) => entry.id)).toEqual(["h1", "c"]);
    expect(folded.hiddenCount).toBe(2);
    expect(foldBeforeNewestHandoff(entries, sessions, true).visible).toBe(entries);
    expect(sessionPillLabel(sessions.total)).toBe("Session 2 of 2");
  });

  it("numbers two handoffs and folds before the newest", () => {
    const entries = [msg("a"), handoff("h1"), msg("b"), handoff("h2"), msg("c")];
    const sessions = deriveHandoffSessions(entries);
    expect(sessions.total).toBe(3);
    expect(sessions.sessionByHandoffId.get("h1")).toBe(2);
    expect(sessions.sessionByHandoffId.get("h2")).toBe(3);
    const folded = foldBeforeNewestHandoff(entries, sessions, false);
    expect(folded.visible.map((entry) => entry.id)).toEqual(["h2", "c"]);
    expect(folded.hiddenCount).toBe(3);
  });
});

describe("formatBriefTokens", () => {
  it("formats counts", () => {
    expect(formatBriefTokens(312_000)).toBe("312k");
    expect(formatBriefTokens(9_400)).toBe("9.4k");
    expect(formatBriefTokens(850)).toBe("850");
  });
});

describe("splitBriefSections", () => {
  it("turns headings into short row labels and keeps a fenced heading as text", () => {
    expect(
      splitBriefSections(
        "## Goal\nShip it.\n\n## Next steps\n```\n## not a heading\n```\n## Files\n",
      ),
    ).toEqual([
      { label: "Goal", body: "Ship it." },
      { label: "Next", body: "```\n## not a heading\n```" },
    ]);
  });

  it("keeps a brief without headings as one unlabeled row", () => {
    expect(splitBriefSections("Plain digest.")).toEqual([{ label: null, body: "Plain digest." }]);
  });
});

describe("usageSinceHandoff", () => {
  it("ignores the report of the session that ended", () => {
    const usage = { updatedAt: "2026-12-18T10:00:00Z" };
    expect(usageSinceHandoff(usage, null)).toBe(usage);
    expect(usageSinceHandoff(usage, "2026-12-18T10:00:01Z")).toBeNull();
    expect(usageSinceHandoff(usage, "2026-12-18T09:59:59Z")).toBe(usage);
  });
});
