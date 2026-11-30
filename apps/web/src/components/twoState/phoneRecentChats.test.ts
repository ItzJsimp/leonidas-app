import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { describe, expect, it } from "vite-plus/test";

import { modelShortName, phoneRecentChats } from "./phoneRecentChats";
import { drawerShortList, railItems } from "./railItems";

const NOW = Date.parse("2026-11-28T12:00:00Z");

function shell(id: string, overrides: Partial<EnvironmentThreadShell> = {}) {
  return {
    environmentId: "env-1",
    id,
    projectId: "project-1",
    title: `Chat ${id}`,
    branch: null,
    latestRun: null,
    runtime: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    pendingBackgroundTasks: [],
    interactionMode: "default",
    createdAt: "2026-11-27T10:00:00Z",
    updatedAt: "2026-11-27T10:00:00Z",
    archivedAt: null,
    modelSelection: { model: "claude-opus-5-5" },
    ...overrides,
  } as unknown as EnvironmentThreadShell;
}

describe("phoneRecentChats", () => {
  it("lists the newest chats first and skips archived ones", () => {
    const rows = phoneRecentChats(
      [
        shell("old", { updatedAt: "2026-11-20T10:00:00Z" }),
        shell("gone", { updatedAt: "2026-11-28T11:00:00Z", archivedAt: "2026-11-28T11:30:00Z" }),
        shell("new", { updatedAt: "2026-11-28T11:00:00Z" }),
      ],
      NOW,
    );
    expect(rows.map((row) => row.threadId)).toEqual(["new", "old"]);
  });

  it("caps the list", () => {
    const threads = Array.from({ length: 10 }, (_, index) => shell(`t${index}`));
    expect(phoneRecentChats(threads, NOW)).toHaveLength(6);
    expect(phoneRecentChats(threads, NOW, 3)).toHaveLength(3);
  });

  it("marks a chat that waits for permission", () => {
    const [row] = phoneRecentChats([shell("a", { hasPendingApprovals: true })], NOW);
    expect(row?.status).toBe("Needs permission");
    expect(row?.dotClass).toContain("amber");
  });

  it("gives a quiet chat no status and a plain title when the title is empty", () => {
    const [row] = phoneRecentChats([shell("a", { title: "   " })], NOW);
    expect(row?.status).toBe("");
    expect(row?.dotClass).toBeNull();
    expect(row?.title).toBe("New chat");
  });

  it("shows when a chat was last used", () => {
    const [row] = phoneRecentChats(
      [shell("a", { latestUserMessageAt: "2026-11-28T11:00:00Z" })],
      NOW,
    );
    expect(row?.time).not.toBe("");
  });
});

describe("phone chat row detail", () => {
  it("names the project and a short model name", () => {
    const [row] = phoneRecentChats(
      [shell("a")],
      NOW,
      6,
      new Map([["env-1:project-1", "Leonidas app"]]),
    );
    expect(row?.project).toBe("Leonidas app");
    expect(row?.model).toBe("Opus 5.5");
  });
  it("leaves the project empty when it is not known", () => {
    expect(phoneRecentChats([shell("a")], NOW)[0]?.project).toBe("");
  });
});

describe("modelShortName", () => {
  it.each([
    ["claude-opus-5-5", "Opus 5.5"],
    ["claude-sonnet-5-5", "Sonnet 5.5"],
    ["claude-haiku-4-5-20251001", "Haiku 4.5"],
    ["gpt-6-luna", "GPT-6 Luna"],
    ["gpt-5.4", "GPT-5.4"],
    ["gemini-3-pro", "gemini-3-pro"],
  ])("%s becomes %s", (id, label) => {
    expect(modelShortName(id)).toBe(label);
  });
});

describe("drawerShortList", () => {
  const input = { business: false, builder: false, scribe: true, pinned: ["inbox", "tasks"] };
  const { main, pinned } = railItems(input);
  const ids = (items: ReadonlyArray<{ readonly id: string }>) => items.map((item) => item.id);

  it("starts with Home and the pinned tabs, in rail order", () => {
    expect(ids(drawerShortList(main, pinned, null))).toEqual([
      "chat",
      "command-center",
      "inbox",
      "tasks",
    ]);
  });

  it("keeps the page you are on in view", () => {
    expect(ids(drawerShortList(main, pinned, "images"))).toContain("images");
  });

  it("is shorter than the full list", () => {
    expect(drawerShortList(main, pinned, null).length).toBeLessThan(main.length);
  });
});
