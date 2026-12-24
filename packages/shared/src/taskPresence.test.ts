import { describe, expect, it } from "@effect/vitest";

import type { TaskBoardTask } from "@t3tools/contracts";

import { onlyCardsLinkedTo, onlyProjectCards, taskChats, taskPresence } from "./taskPresence.ts";

const shell = (id: string, activityRunStatus: string | null | undefined) =>
  [
    id,
    {
      id,
      title: `Chat ${id}`,
      modelSelection: { instanceId: "claudeAgent", model: "claude-sonnet-5-5" },
      activityRunStatus,
    },
  ] as const;

const shells = (...entries: ReadonlyArray<ReturnType<typeof shell>>) =>
  new Map(entries) as unknown as Parameters<typeof taskPresence>[1];

describe("taskPresence", () => {
  it("lists only linked chats whose run is running or waiting", () => {
    const result = taskPresence(
      { threadIds: ["a", "b", "c", "d", "e"] } as never,
      shells(
        shell("a", "running"),
        shell("b", "waiting"),
        shell("c", null),
        shell("d", undefined),
        shell("e", "preparing"),
        shell("other", "running"),
      ),
    );
    expect(result.map((chat) => [chat.threadId, chat.status])).toEqual([
      ["a", "running"],
      ["b", "waiting"],
    ]);
    expect(result[0]).toMatchObject({
      title: "Chat a",
      agent: "claudeAgent",
      model: "claude-sonnet-5-5",
    });
  });

  it("reads the run state of a chat as the app holds it", () => {
    const appShell = (id: string, status: string) =>
      [
        id,
        {
          id,
          title: `Chat ${id}`,
          modelSelection: { instanceId: "claudeAgent", model: "claude-sonnet-5-5" },
          runtime: { status },
        },
      ] as const;
    const result = taskPresence(
      { threadIds: ["a", "b"] } as never,
      new Map([appShell("a", "running"), appShell("b", "idle")]) as never,
    );
    expect(result.map((chat) => [chat.threadId, chat.status])).toEqual([["a", "running"]]);
  });

  it("drops a chat the moment its run stops", () => {
    const task = { threadIds: ["a"] } as never;
    expect(taskPresence(task, shells(shell("a", "running")))).toHaveLength(1);
    expect(taskPresence(task, shells(shell("a", null)))).toHaveLength(0);
  });

  it("reads the old single claim, skips a thread twice, and ignores unknown chats", () => {
    const task = { threadIds: ["a"], claimedAgent: { threadId: "a" } } as never;
    expect(taskPresence(task, shells(shell("a", "running")))).toHaveLength(1);
    expect(
      taskPresence({ claimedAgent: { threadId: "old" } } as never, shells(shell("old", "waiting"))),
    ).toHaveLength(1);
    expect(taskPresence({ threadIds: ["gone"] } as never, shells())).toEqual([]);
  });
});

describe("taskChats", () => {
  it("lists idle chats after working ones and skips a thread with no shell", () => {
    const result = taskChats(
      { threadIds: ["a", "b", "gone", "c"] } as never,
      shells(shell("a", null), shell("b", "running"), shell("c", "waiting")),
    );
    expect(result.map((chat) => [chat.threadId, chat.status])).toEqual([
      ["b", "running"],
      ["c", "waiting"],
      ["a", "idle"],
    ]);
  });
});

describe("onlyCardsLinkedTo", () => {
  it("keeps cards that list the chat or claim it", () => {
    type Card = { id: string } & Pick<TaskBoardTask, "threadIds" | "claimedAgent">;
    const cards = [
      { id: "a", threadIds: ["t1", "t2"], claimedAgent: null },
      { id: "b", threadIds: [], claimedAgent: { threadId: "t1" } },
      { id: "c", threadIds: ["t3"], claimedAgent: null },
    ] as unknown as ReadonlyArray<Card>;
    expect(onlyCardsLinkedTo(cards, "t1").map((card) => card.id)).toEqual(["a", "b"]);
    expect(onlyCardsLinkedTo(cards, "none")).toEqual([]);
  });
});

describe("onlyProjectCards", () => {
  const board = {
    projects: [
      { projectId: "p1", slug: "alpha", name: "Alpha" },
      { projectId: "p2", slug: "beta", name: "Beta" },
    ],
    tasks: [
      { id: "own", projectId: "p1", projectSlug: "alpha" },
      { id: "other-id", projectId: "p2", projectSlug: "alpha" },
      { id: "legacy", projectSlug: "alpha" },
      { id: "legacy-other", projectSlug: "beta" },
      { id: "orphan" },
      { id: "null-slug", projectSlug: null },
    ],
  } as never as Parameters<typeof onlyProjectCards>[0];

  it("keeps a card with the matching projectId", () => {
    expect(onlyProjectCards(board, "p1").tasks.map((task) => task.id)).toContain("own");
  });

  it("drops a card with another projectId even when its projectSlug matches", () => {
    expect(onlyProjectCards(board, "p1").tasks.map((task) => task.id)).not.toContain("other-id");
  });

  it("keeps a card with no projectId when its projectSlug belongs to a project with that projectId", () => {
    expect(onlyProjectCards(board, "p1").tasks.map((task) => task.id)).toContain("legacy");
    expect(onlyProjectCards(board, "p2").tasks.map((task) => task.id)).not.toContain("legacy");
  });

  it("drops a card with neither a projectId nor a matching projectSlug", () => {
    const ids = onlyProjectCards(board, "p1").tasks.map((task) => task.id);
    expect(ids).not.toContain("orphan");
    expect(ids).not.toContain("null-slug");
    expect(ids).not.toContain("legacy-other");
  });

  it("narrows projects to the matching ones", () => {
    expect(onlyProjectCards(board, "p2").projects.map((project) => project.projectId)).toEqual([
      "p2",
    ]);
  });

  it("gives the same result when called twice", () => {
    expect(onlyProjectCards(board, "p1")).toEqual(onlyProjectCards(board, "p1"));
  });
});
