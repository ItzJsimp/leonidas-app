import { describe, expect, it } from "@effect/vitest";

import { LOG_SEARCH_EXCERPT_CHARS, LOG_SEARCH_MAX_MATCHES, searchLog } from "./logSearch.ts";

const message = (role: string, text: string, n = 0) => ({
  role,
  text,
  createdAt: `2026-01-01T00:00:0${n}.000Z`,
});

describe("searchLog", () => {
  it("finds a fact in an old message, newest first, ignoring case and other roles", () => {
    const found = searchLog(
      [
        message("user", "the staging password hint is BLUEFIN", 1),
        message("system", "bluefin in a system note", 2),
        message("assistant", "Noted: bluefin is the hint", 3),
      ],
      "BlueFin",
    );
    expect(found.map((match) => match.role)).toEqual(["assistant", "user"]);
  });

  it("recalls reasoning and deep notes from earlier sessions", () => {
    const found = searchLog(
      [
        message("reasoning", "Session 1 chose SQLite because WAL fits one writer", 1),
        message("deep_notes", "Dead end: Postgres needs a daemon", 2),
        message("tool", "sqlite in tool output", 3),
      ],
      "sqlite",
    );
    expect(found.map((match) => match.role)).toEqual(["reasoning"]);
    expect(searchLog([message("deep_notes", "Dead end: Postgres")], "postgres")[0]?.role).toBe(
      "deep_notes",
    );
  });

  it("caps matches and excerpt size so one call stays near 1,000 tokens", () => {
    const messages = Array.from({ length: 50 }, (_, index) =>
      message("user", `${"x ".repeat(2_000)}needle ${"y ".repeat(2_000)}`, index % 10),
    );
    const found = searchLog(messages, "needle", 99);
    expect(found).toHaveLength(LOG_SEARCH_MAX_MATCHES);
    const total = found.reduce((sum, match) => sum + match.excerpt.length, 0);
    expect(total).toBeLessThanOrEqual(LOG_SEARCH_MAX_MATCHES * (LOG_SEARCH_EXCERPT_CHARS + 6));
    expect(found[0]!.excerpt).toContain("needle");
  });

  it("returns nothing for an empty query or no match", () => {
    expect(searchLog([message("user", "hello")], "  ")).toEqual([]);
    expect(searchLog([message("user", "hello")], "absent")).toEqual([]);
  });
});
