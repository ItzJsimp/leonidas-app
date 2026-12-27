import type { DesktopLocalBuild, DesktopUpdateState } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  localChangeLanding,
  localChangeRepair,
  localChangeStatus,
  orderedLocalNotes,
  readyLocalBuild,
  resolveLocalApply,
} from "./localBuild.logic";

const change = (patch: Partial<DesktopLocalBuild["changes"][number]> = {}) => ({
  id: "one",
  sha: "s1",
  threadId: "t1",
  notes: ["Added one"],
  status: "approved" as const,
  error: "",
  approvedAt: "2026-12-25T10:00:00Z",
  live: false,
  ...patch,
});
const build = (patch: Partial<DesktopLocalBuild> = {}): DesktopLocalBuild => ({
  state: "ready",
  message: "",
  applies: "restart",
  notes: [{ id: "one:s1", note: "Added one", isNew: true }],
  changes: [change()],
  ...patch,
});
const now = { enabled: true, runningCount: 0, idleMs: 4_000 };

describe("readyLocalBuild", () => {
  const state = (patch: Partial<DesktopUpdateState>) =>
    ({
      status: "up-to-date",
      downloadedVersion: null,
      localUpdateSha: "s2",
      localBuild: build(),
      ...patch,
    }) as DesktopUpdateState;

  it("waits behind a downloaded release, also while a routine check hides its status", () => {
    expect(readyLocalBuild(state({}))).not.toBeNull();
    for (const status of ["downloaded", "checking", "error"] as const) {
      expect(readyLocalBuild(state({ status, downloadedVersion: "0.124.332" }))).toBeNull();
    }
  });
});

describe("resolveLocalApply", () => {
  it("reloads interface changes at once, but not while the owner types", () => {
    const reload = build({ applies: "reload" });
    expect(resolveLocalApply({ ...now, build: reload, runningCount: 3 })).toBe("reload");
    expect(resolveLocalApply({ ...now, build: reload, idleMs: 500 })).toBeNull();
    expect(resolveLocalApply({ ...now, build: reload, enabled: false })).toBeNull();
  });
  it("restarts for an approved change, and pauses running agents first", () => {
    expect(resolveLocalApply({ ...now, build: build() })).toBe("restart");
    expect(resolveLocalApply({ ...now, build: build(), runningCount: 1 })).toBe("pause-agents");
  });
  it("keeps other restarts for an idle moment", () => {
    const landed = build({ notes: [{ id: "abc", note: "Fixed x", isNew: true }] });
    expect(resolveLocalApply({ ...now, build: landed })).toBeNull();
    expect(resolveLocalApply({ ...now, build: landed, idleMs: 300_000 })).toBe("restart");
    expect(
      resolveLocalApply({ ...now, build: landed, idleMs: 300_000, runningCount: 1 }),
    ).toBeNull();
  });
});

it("lists new notes first and each note once", () => {
  const notes = [
    { id: "a", note: "Old", isNew: false },
    { id: "b", note: "New", isNew: true },
    { id: "c", note: "New", isNew: true },
  ];
  expect(orderedLocalNotes(build({ notes })).map((entry) => entry.note)).toEqual(["New", "Old"]);
});

it("names the state and the landing time of a change", () => {
  expect(localChangeStatus(change({ live: true })).label).toBe("Live");
  expect(localChangeStatus(change({ status: "conflict" })).problem).toBe(true);
  const approved = Date.parse("2026-12-25T10:00:00Z");
  expect(localChangeLanding(change(), approved)).toMatch(/^Lands on main at \d/);
  expect(localChangeLanding(change(), approved + 3 * 3_600_000)).toBe("Lands on main soon");
  expect(localChangeLanding(change({ status: "not_landed" }), approved)).toBeNull();
});

it("sends a stuck change back to its agent once per commit", () => {
  expect(localChangeRepair(change())).toBeNull();
  expect(localChangeRepair(change({ status: "not_landed", threadId: "" }))).toBeNull();
  const repair = localChangeRepair(change({ status: "not_landed", error: "red: tsc" }));
  expect(repair?.key).toBe("one:s1:not_landed");
  expect(repair?.text).toContain("red: tsc");
  expect(repair?.text).toContain("-Action Update -Id one");
});
