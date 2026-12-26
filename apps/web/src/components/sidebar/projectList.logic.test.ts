import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { describe, expect, it } from "vite-plus/test";

import { buildProjectList, chatRowState } from "./projectList.logic";

const NOW = Date.parse("2026-12-24T12:00:00.000Z");

function shell(id: string, over: Record<string, unknown> = {}): EnvironmentThreadShell {
  return {
    id,
    environmentId: "env",
    projectId: "bakery",
    title: id,
    archivedAt: null,
    updatedAt: "2026-12-24T11:00:00.000Z",
    lastActivityAt: "2026-12-24T11:00:00.000Z",
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    modelSelection: { instanceId: "claude", model: "claude-sonnet-5-6" },
    runtime: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pullRequests: [],
    ...over,
  } as unknown as EnvironmentThreadShell;
}

const helperOf = (root: string) => ({
  lineage: { parentThreadId: root, relationshipToParent: "subagent", rootThreadId: root },
});
const group = (id: string) => ({ id, memberProjects: [{ environmentId: "env", id }] });

const build = (
  threads: EnvironmentThreadShell[],
  over: Partial<Parameters<typeof buildProjectList<ReturnType<typeof group>>>[0]> = {},
) =>
  buildProjectList({
    groups: [group("trail"), group("bakery")],
    threads,
    projectChatOn: () => true,
    isAway: () => false,
    now: NOW,
    ...over,
  });

const ids = (chats: ReadonlyArray<{ thread: { id: string } }>) => chats.map((c) => c.thread.id);

describe("buildProjectList", () => {
  it("puts a project that waits on the user first and counts what waits", () => {
    const { projects } = build([
      shell("hike", { projectId: "trail", runtime: { status: "running" } }),
      shell("main", { projectChat: true }),
      shell("fix", { ...helperOf("main"), hasPendingApprovals: true }),
      shell("compare", { ...helperOf("main"), hasPendingUserInput: true }),
      shell("speed", { ...helperOf("main"), runtime: { status: "running" } }),
    ]);
    expect(projects.map((p) => [p.group.id, p.line])).toEqual([
      ["bakery", "2 waiting on you"],
      ["trail", "1 working"],
    ]);
    expect(projects[0]!.projectChat?.id).toBe("main");
    expect(projects[0]!.helpers.map((h) => h.state)).toEqual(["waiting", "waiting", "working"]);
  });

  it("keeps the user's chats apart from helpers, and a helper of a manual chat out", () => {
    const { projects, loose } = build(
      [
        shell("main", { projectChat: true }),
        shell("fix", helperOf("main")),
        shell("mine"),
        shell("inside-mine", helperOf("mine")),
        shell("away"),
        shell("gone", { archivedAt: "2026-12-20T00:00:00.000Z" }),
        shell("trip", { projectId: "scratch" }),
      ],
      { isAway: (thread) => thread.id === "away" },
    );
    const bakery = projects.find((p) => p.group.id === "bakery")!;
    expect(ids(bakery.helpers)).toEqual(["fix"]);
    expect(ids(bakery.chats)).toEqual(["mine"]);
    expect(ids(loose)).toEqual(["trip"]);
  });

  it("shows an open pull request as ready, and puts finished helpers last", () => {
    const done = Array.from({ length: 5 }, (_, n) =>
      shell(`done-${n}`, { ...helperOf("main"), lastActivityAt: `2026-12-24T0${n}:00:00.000Z` }),
    );
    const link = { number: 42, url: "https://github.com/a/b/pull/42", snapshot: { state: "open" } };
    const { projects } = build([
      shell("main", { projectChat: true }),
      ...done,
      shell("filter", { ...helperOf("main"), pullRequests: [link] }),
    ]);
    const bakery = projects.find((p) => p.group.id === "bakery")!;
    expect(bakery.line).toBe("1 ready for review");
    expect(ids(bakery.helpers)).toEqual([
      "filter",
      "done-4",
      "done-3",
      "done-2",
      "done-1",
      "done-0",
    ]);
  });

  it("lets an old failure go, and ignores the Project chat where the switch is off", () => {
    const failed = { runtime: { status: "failed" } };
    const old = { ...failed, lastActivityAt: "2026-12-20T00:00:00.000Z" };
    expect(build([shell("a", failed)]).projects.map((p) => p.line)).toContain(
      "1 stopped with an error",
    );
    expect(build([shell("a", old)]).projects.every((p) => p.state === "idle")).toBe(true);
    const off = build([shell("main", { projectChat: true })], { projectChatOn: () => false });
    const bakery = off.projects.find((p) => p.group.id === "bakery")!;
    expect(bakery.projectChat).toBeNull();
    expect(ids(bakery.chats)).toEqual(["main"]);
  });
});

describe("chatRowState", () => {
  const finished = { latestRun: { status: "completed", completedAt: "2026-12-24T10:00:00.000Z" } };
  const before = "2026-12-24T09:00:00.000Z";
  const after = "2026-12-24T11:00:00.000Z";

  it("says Done until the user opens the chat, then shows a check", () => {
    expect(chatRowState(shell("a", finished), before)).toBe("done");
    expect(chatRowState(shell("a", finished), after)).toBe("seen");
  });

  it("puts a request to the user before the run state", () => {
    const asks = { runtime: { status: "running" }, hasPendingApprovals: true };
    expect(chatRowState(shell("a", asks), before)).toBe("needsYou");
    expect(chatRowState(shell("a", { runtime: { status: "running" } }), before)).toBe("working");
    expect(chatRowState(shell("a", { runtime: { status: "failed" } }), before)).toBe("failed");
  });

  it("says nothing for a chat that never finished a run", () => {
    expect(chatRowState(shell("a"), before)).toBe("none");
    const stopped = { latestRun: { status: "interrupted", completedAt: after } };
    expect(chatRowState(shell("a", stopped), before)).toBe("none");
  });
});
