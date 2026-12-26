import type { TaskBoardTask } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { isProjectChat } from "./projectChat.logic";
import { buildWork, workRows } from "./workTab.logic";

type Input = Parameters<typeof buildWork>[0];

const at = DateTime.makeUnsafe("2026-12-22T08:00:00Z");
const card = (id: string, fields: Partial<TaskBoardTask> = {}) =>
  ({
    id,
    title: `Card ${id}`,
    description: "",
    status: "in_progress",
    claimedAgent: null,
    ...fields,
  }) as TaskBoardTask;
const agent = (childThreadId: string, status: string, fields: object = {}) =>
  ({
    id: `node-${childThreadId}`,
    childThreadId,
    status,
    title: `Helper ${childThreadId}`,
    model: "claude-sonnet-5-6",
    prompt: "",
    result: null,
    origin: "app_owned",
    startedAt: at,
    completedAt: null,
    updatedAt: at,
    ...fields,
  }) as unknown as Input["subagents"][number];
const shell = (id: string, fields: object = {}) =>
  ({
    id,
    title: `Chat ${id}`,
    modelSelection: { instanceId: "claude", model: "claude-sonnet-5-6" },
    runtime: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pullRequests: [],
    ...fields,
  }) as unknown as Input["shells"][number];
const running = { runtime: { status: "running" } };

const build = (input: Partial<Input>) =>
  buildWork({ projectChatId: "main", cards: [], subagents: [], asking: [], shells: [], ...input });
/** Each group that holds something, with its item ids. */
const layout = (input: Partial<Input>) =>
  Object.fromEntries(
    Object.entries(build(input))
      .filter(([, items]) => items.length > 0)
      .map(([group, items]) => [group, items.map((item) => item.id)]),
  );

describe("buildWork", () => {
  it("moves a card from Working to Waiting on you when its helper asks", () => {
    const cards = [card("a", { threadIds: ["h"] })];
    const subagents = [agent("h", "running")];
    expect(layout({ cards, subagents })).toEqual({ working: ["a"] });
    const asking = [shell("h", { ...running, hasPendingApprovals: true })];
    expect(layout({ cards, subagents, asking })).toEqual({ waitingOnYou: ["a"] });
    expect(build({ cards, subagents, asking }).waitingOnYou[0]?.helpers[0]?.state).toBe("approval");
  });

  it("puts a blocked review in Waiting on you", () => {
    const cards = [card("a", { status: "review", threadIds: ["h"] })];
    expect(layout({ cards })).toEqual({ readyForReview: ["a"] });
    expect(layout({ cards, asking: [shell("h", { hasPendingUserInput: true })] })).toEqual({
      waitingOnYou: ["a"],
    });
  });

  it("never says Working after the report arrived, also when the helper's chat lags", () => {
    const cards = [card("a", { threadIds: ["h"] })];
    const work = build({
      cards,
      subagents: [agent("h", "completed", { result: "Done" })],
      shells: [shell("h", running)],
    });
    expect(work.working).toEqual([]);
    expect(work.idle[0]?.helpers[0]?.state).toBe("idle");
  });

  it("counts a failed helper as waiting until a newer helper takes the card", () => {
    const failed = agent("h1", "failed", { result: "No access" });
    const one = build({ cards: [card("a", { threadIds: ["h1"] })], subagents: [failed] });
    expect(one.waitingOnYou[0]?.helpers[0]).toMatchObject({ state: "failed", error: "No access" });
    expect(
      layout({
        cards: [card("a", { threadIds: ["h1", "h2"] })],
        subagents: [failed, agent("h2", "running")],
      }),
    ).toEqual({ working: ["a"] });
  });

  it("keeps a helper that ended blocked in Waiting on you, with its reason", () => {
    const cards = [card("a", { threadIds: ["h"] })];
    const result = "❌ Blocked · README fix\n\nThe folder is read only.\n";
    const subagents = [agent("h", "completed", { result })];
    const blocked = build({
      cards,
      subagents,
      shells: [shell("h", { lastReplyStatus: "blocked" })],
    });
    expect(blocked.waitingOnYou[0]?.helpers[0]).toMatchObject({
      state: "blocked",
      error: "The folder is read only.",
    });
    expect(layout({ cards, subagents })).toEqual({ waitingOnYou: ["a"] });
    const plain = [agent("h", "completed", { result: "Blocked users now see a notice." })];
    const done = build({ cards, subagents: plain, shells: [shell("h")] });
    expect(done.idle[0]?.helpers[0]?.state).toBe("idle");
  });

  it("shows a helper that no card names, and one deeper in the tree that asks", () => {
    expect(
      layout({
        subagents: [agent("h", "running"), agent("old", "completed")],
        asking: [shell("deep", { hasPendingApprovals: true })],
      }),
    ).toEqual({ waitingOnYou: ["helper:deep"], working: ["helper:h"], done: ["helper:old"] });
  });

  it("puts a helper under the card its brief names, with its model and effort", () => {
    const cards = [card("task-1", { status: "todo" }), card("task-12", { status: "todo" })];
    const prompt = "Goal: fix it\nContext: Task card task-1.\nLimits: none\nDone when: fixed";
    const work = build({
      cards,
      subagents: [agent("h", "running", { prompt })],
      shells: [
        shell("h", {
          modelSelection: {
            instanceId: "codex",
            model: "gpt-6-luna",
            options: [{ id: "reasoningEffort", value: "low" }],
          },
        }),
      ],
    });
    expect(work.working.map((item) => item.id)).toEqual(["task-1"]);
    expect(work.working[0]?.helpers[0]?.model).toBe("GPT-6-Luna Low");
    expect(work.idle).toEqual([]);
  });

  it("leaves out backlog cards and agent run records, and the Project chat as its own helper", () => {
    const work = build({
      cards: [
        card("todo", { status: "todo" }),
        card("filed", { status: "todo", createdByThreadId: "main" }),
        card("run", { kind: "agent_run" }),
        card("parked", { status: "parked" }),
        card("mine", { threadIds: ["main"] }),
      ],
      shells: [shell("main", running)],
    });
    expect(work.idle.map((item) => [item.id, item.helpers.length])).toEqual([
      ["filed", 0],
      ["mine", 0],
    ]);
    expect(work.working).toEqual([]);
  });

  it("puts finished work with an open pull request up for review, until it merges", () => {
    const linked = (state: string, source = "agent") => ({
      pullRequests: [{ source, snapshot: { state } }],
    });
    const cards = [card("a", { threadIds: ["h"] })];
    const layoutOf = (status: string, fields: object) =>
      layout({
        cards,
        subagents: [agent("h", status), agent("loose", status)],
        shells: [shell("h", fields), shell("loose", fields)],
      });
    expect(layoutOf("completed", linked("open"))).toEqual({
      readyForReview: ["a", "helper:loose"],
    });
    expect(layoutOf("running", linked("open"))).toEqual({ working: ["a", "helper:loose"] });
    const rest = { idle: ["a"], done: ["helper:loose"] };
    expect(layoutOf("completed", linked("merged"))).toEqual(rest);
    expect(layoutOf("completed", linked("open", "stack-dismissed"))).toEqual(rest);
  });

  it("shows a blocked card as idle, and a manual step or review request as the user's turn", () => {
    expect(
      layout({
        cards: [
          card("stuck", { status: "blocked" }),
          card("step", { request: "manual" }),
          card("look", { request: "review" }),
        ],
      }),
    ).toEqual({ waitingOnYou: ["step"], readyForReview: ["look"], idle: ["stuck"] });
  });

  it("reads the stopping point", () => {
    const description = "Text\n\n## Stopping point\n\nTests are next.\n";
    expect(build({ cards: [card("a", { description })] }).idle[0]?.stoppingPoint).toBe(
      "Tests are next.",
    );
  });
});

describe("workRows", () => {
  it("drops empty groups and the rows of a closed group", () => {
    const work = build({ cards: [card("a", { status: "review" }), card("b", { status: "done" })] });
    expect(workRows(work, new Set(["done"])).map((row) => `${row.kind}:${row.id}`)).toEqual([
      "group:readyForReview",
      "item:a",
      "group:done",
    ]);
  });
});

describe("isProjectChat", () => {
  const settings = { replyStyle: "leonidas" };
  const thread = { id: "main" as never, projectChat: true };
  it("needs both the switch and the flag", () => {
    expect(isProjectChat(settings, thread)).toBe(false);
    expect(isProjectChat({ ...settings, projectChatEnabled: false }, thread)).toBe(false);
    expect(isProjectChat({ ...settings, projectChatEnabled: true }, { id: thread.id })).toBe(false);
    expect(isProjectChat({ ...settings, projectChatEnabled: true }, thread)).toBe(true);
  });
});
