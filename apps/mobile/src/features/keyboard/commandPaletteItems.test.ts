import { describe, expect, it } from "vite-plus/test";

import {
  filterCommandPaletteItems,
  nextPaletteIndex,
  type CommandPaletteItem,
} from "./commandPaletteItems";

function item(
  key: string,
  title: string,
  kind: CommandPaletteItem["kind"],
  searchTerms: string[] = [],
): CommandPaletteItem {
  return { key, title, kind, searchTerms, run: () => {} };
}

const items = [
  item("new", "New thread in…", "action", ["project", "create"]),
  item("settings", "Open settings", "action", ["preferences"]),
  item("project", "Mobile app", "project", ["/workspaces/mobile", "new thread"]),
  item("siva:one", "Keyboard shortcuts", "thread", ["Mobile app", "Siva"]),
  item("mac:one", "Mobile app", "thread", ["Mac"]),
];
const emptyMatches = new Set<string>();

describe("filterCommandPaletteItems", () => {
  it("shows actions and recent threads in their original order when the query is empty", () => {
    expect(filterCommandPaletteItems(items, "", emptyMatches).map((item) => item.key)).toEqual([
      "new",
      "settings",
      "siva:one",
      "mac:one",
    ]);
  });

  it("matches query tokens across titles and metadata and ranks exact titles first", () => {
    expect(
      filterCommandPaletteItems(items, " MOBILE app ", emptyMatches).map((item) => item.key),
    ).toEqual(["project", "mac:one", "siva:one"]);
    expect(
      filterCommandPaletteItems(items, "siva keyboard", emptyMatches).map((item) => item.key),
    ).toEqual(["siva:one"]);
  });

  it("supports the desktop actions-only prefix and action aliases", () => {
    expect(filterCommandPaletteItems(items, ">", emptyMatches).map((item) => item.key)).toEqual([
      "new",
      "settings",
    ]);
    expect(
      filterCommandPaletteItems(items, "> preferences", emptyMatches).map((item) => item.key),
    ).toEqual(["settings"]);
    expect(
      filterCommandPaletteItems(items, "> new thread", emptyMatches).map((item) => item.key),
    ).toEqual(["new"]);
  });

  it("includes server content matches scoped to the correct environment, except in actions-only mode", () => {
    const matches = new Set(["siva:one", "project"]);
    expect(
      filterCommandPaletteItems(items, "message content", matches).map((item) => item.key),
    ).toEqual(["siva:one"]);
    expect(filterCommandPaletteItems(items, "> message content", matches)).toEqual([]);
  });
});

describe("nextPaletteIndex", () => {
  it("wraps arrow navigation in both directions and handles empty results", () => {
    expect(nextPaletteIndex(0, -1, 3)).toBe(2);
    expect(nextPaletteIndex(2, 1, 3)).toBe(0);
    expect(nextPaletteIndex(0, 1, 3)).toBe(1);
    expect(nextPaletteIndex(0, -1, 0)).toBe(0);
    expect(nextPaletteIndex(0, 1, 0)).toBe(0);
  });

  it("matches chats with the shared rule: any order, phrases, exclusions and message hits", () => {
    const chat = (key: string, title: string, fields: string[]): CommandPaletteItem => ({
      ...item(key, title, "thread"),
      threadMatchFields: [title, ...fields],
    });
    const chats = [
      chat("a", "Fix auth bug", ["Alpha", "feature/login"]),
      chat("b", "Legacy auth bug", ["Alpha"]),
      chat("c", "Notes", ["Alpha"]),
    ];
    const keys = (query: string, matches = emptyMatches) =>
      filterCommandPaletteItems(chats, query, matches)
        .map((entry) => entry.key)
        .sort();

    expect(keys("bug auth")).toEqual(["a", "b"]);
    expect(keys('"auth bug"')).toEqual(["a", "b"]);
    expect(keys('"bug auth"')).toEqual([]);
    expect(keys("auth login")).toEqual(["a"]);
    expect(keys("auth -legacy")).toEqual(["a"]);
    expect(keys("zzz", new Set(["c"]))).toEqual(["c"]);
    expect(keys("zzz -notes", new Set(["c"]))).toEqual([]);
  });
});

describe("chat order in filterCommandPaletteItems", () => {
  const chat = (key: string, title: string, recency: number): CommandPaletteItem => ({
    ...item(key, title, "thread", ["Mac"]),
    recency,
  });
  const chats = [chat("a", "Alpha", 3_000), chat("b", "Beta", 2_000), chat("c", "Gamma", 1_000)];
  const keys = (matchTimes?: ReadonlyMap<string, number>) =>
    filterCommandPaletteItems(chats, "mac", new Set(["a", "b", "c"]), matchTimes).map(
      (entry) => entry.key,
    );

  it("lists chats by their last message, newest first", () => {
    expect(keys()).toEqual(["a", "b", "c"]);
  });

  it("lists chats by the time of the matching message when there is one", () => {
    expect(
      keys(
        new Map([
          ["c", 9_000],
          ["a", 500],
        ]),
      ),
    ).toEqual(["c", "b", "a"]);
  });
});
