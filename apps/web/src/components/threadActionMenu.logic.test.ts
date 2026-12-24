import { describe, expect, it } from "vite-plus/test";

import {
  buildDraftActionMenuItems,
  buildThreadActionMenuItems,
  type ThreadActionMenuState,
} from "./threadActionMenu.logic";

const baseState: ThreadActionMenuState = {
  canOperate: true,
  branch: null,
  projectFilter: null,
  isPoppedOut: null,
  isPinned: false,
  isStarred: false,
  isSettled: false,
  autoSettleEnabled: true,
  isSnoozed: false,
  canSnoozeNow: true,
  isRegeneratingTitle: false,
  isRunning: false,
  supports: {
    settlement: true,
    autoSettleOptOut: true,
    snooze: true,
    pinning: true,
    starring: true,
    titleRegeneration: true,
  },
  snoozePresets: [
    { id: "hour", label: "In 1 hour", whenLabel: "3:00 PM", snoozedUntil: "2026-08-07T15:00:00Z" },
  ],
};

const noShelfState: ThreadActionMenuState = {
  ...baseState,
  supports: { ...baseState.supports, settlement: false },
};

function ids(state: ThreadActionMenuState): string[] {
  return buildThreadActionMenuItems(state).map((item) => item.id);
}

function allIds(state: ThreadActionMenuState): string[] {
  const flatten = (items: ReturnType<typeof buildThreadActionMenuItems>): string[] =>
    items.flatMap((item) => [item.id, ...(item.children ? flatten(item.children) : [])]);
  return flatten(buildThreadActionMenuItems(state));
}

describe("buildThreadActionMenuItems", () => {
  it.each([false, true])(
    "disables both lifecycle directions without permission (reversed: %s)",
    (reversed) => {
      const items = buildThreadActionMenuItems({
        ...baseState,
        canOperate: false,
        isPinned: reversed,
        isStarred: reversed,
        isSettled: reversed,
        isSnoozed: reversed,
      });
      const expected = reversed
        ? [
            "unpin",
            "unstar",
            "unsettle",
            "unsnooze",
            "rename",
            "regenerate-title",
            "regenerate-title-hint",
            "auto-settle",
            "delete",
          ]
        : [
            "pin",
            "star",
            "settle",
            "snooze",
            "rename",
            "regenerate-title",
            "regenerate-title-hint",
            "auto-settle",
            "delete",
          ];
      expect(items.filter((item) => item.disabled).map((item) => item.id)).toEqual(expected);
      expect(
        items.find((item) => item.id === "snooze")?.children?.every((child) => child.disabled) ??
          true,
      ).toBe(true);
    },
  );

  it("preserves local actions and restores mutations after a grant", () => {
    const denied = buildThreadActionMenuItems({ ...baseState, canOperate: false, branch: "main" });
    expect(denied.filter((item) => !item.disabled).map((item) => item.id)).toEqual([
      "new-thread-on-branch",
      "mark-unread",
      "copy",
      "project-settings",
    ]);
    const allowed = buildThreadActionMenuItems({ ...baseState, canOperate: true });
    expect(allowed.every((item) => !item.disabled)).toBe(true);
  });

  it("hides lifecycle items when the environment lacks the capabilities", () => {
    expect(
      ids({
        ...baseState,
        supports: {
          settlement: false,
          autoSettleOptOut: false,
          snooze: false,
          pinning: false,
          starring: false,
          titleRegeneration: false,
        },
      }),
    ).toEqual(["rename", "mark-unread", "copy", "project-settings", "archive", "delete"]);
  });

  it("offers star or unstar by state, and hides both when the server cannot star", () => {
    expect(ids(baseState)).toContain("star");
    expect(ids({ ...baseState, isStarred: true })).toContain("unstar");
    expect(ids({ ...baseState, isStarred: true })).not.toContain("star");
    expect(
      ids({ ...baseState, supports: { ...baseState.supports, starring: false } }),
    ).not.toContain("star");
  });

  it("groups project settings with utility actions before delete", () => {
    const items = buildThreadActionMenuItems(baseState);
    const copyIndex = items.findIndex((item) => item.id === "copy");
    expect(items[copyIndex + 1]).toMatchObject({
      id: "project-settings",
      label: "Project settings",
      icon: "settings",
    });
    expect(items[copyIndex + 2]?.id).toBe("delete");
  });

  it("offers project filtering only for surfaces with a scoped thread list", () => {
    expect(ids(baseState)).not.toContain("filter-by-project");
    expect(
      buildThreadActionMenuItems({
        ...baseState,
        projectFilter: { label: "Beta Project", isActive: false },
      }).find((item) => item.id === "filter-by-project"),
    ).toMatchObject({ label: "Filter by Beta Project", icon: "folder-tree" });
  });

  it("offers the way back to all projects once the list is scoped", () => {
    const items = buildThreadActionMenuItems({
      ...baseState,
      projectFilter: { label: "Beta Project", isActive: true },
    });
    const filterIndex = items.findIndex((candidate) => candidate.id === "filter-by-project");
    expect(items[filterIndex]).toMatchObject({ label: "Show all projects", icon: "folder-tree" });
    expect(items[filterIndex - 1]?.id).toBe("mark-unread");
    expect(items[filterIndex + 1]?.id).toBe("auto-settle");
  });

  it("offers a chat window only where the app can open one, and the way back from it", () => {
    const popout = (isPoppedOut: boolean | null) =>
      buildThreadActionMenuItems({ ...baseState, isPoppedOut }).find((item) => item.id === "popout")
        ?.label;
    expect(popout(null)).toBeUndefined();
    expect(popout(false)).toBe("Open in its own window");
    expect(popout(true)).toBe("Return to main window");
  });

  it("includes branch items only for threads with a branch", () => {
    const withBranch = allIds({ ...baseState, branch: "feat/menu" });
    expect(withBranch).toContain("new-thread-on-branch");
    expect(withBranch).toContain("copy-branch");
    expect(allIds(baseState)).not.toContain("new-thread-on-branch");
    expect(allIds(baseState)).not.toContain("copy-branch");
  });

  it("flips lifecycle labels with thread state", () => {
    expect(ids({ ...baseState, isPinned: true, isSettled: true, isSnoozed: true })).toEqual(
      expect.arrayContaining(["unpin", "unsettle", "unsnooze"]),
    );
    expect(ids(baseState)).toEqual(expect.arrayContaining(["pin", "settle", "snooze"]));
  });

  it("offers auto-settle as a submenu with the current option checked", () => {
    const find = (state: ThreadActionMenuState) =>
      buildThreadActionMenuItems(state).find((item) => item.id === "auto-settle");
    const on = find(baseState);
    expect(on?.label).toBe("Archive by itself");
    expect(on?.children?.map((child) => [child.id, child.checked])).toEqual([
      ["auto-settle:enabled", true],
      ["auto-settle:disabled", false],
    ]);
    const off = find({ ...baseState, autoSettleEnabled: false });
    expect(off?.children?.map((child) => child.checked)).toEqual([false, true]);
    const items = buildThreadActionMenuItems(baseState);
    expect(items[items.findIndex((item) => item.id === "mark-unread") + 1]?.id).toBe("auto-settle");
    expect(
      ids({ ...baseState, supports: { ...baseState.supports, autoSettleOptOut: false } }),
    ).not.toContain("auto-settle");
  });

  it("disables snooze when the thread cannot snooze, keeping presets visible", () => {
    const snooze = buildThreadActionMenuItems({ ...baseState, canSnoozeNow: false }).find(
      (item) => item.id === "snooze",
    );
    expect(snooze?.disabled).toBe(true);
    expect(snooze?.children?.map((child) => child.id)).toEqual(["snooze:hour", "snooze:custom"]);
  });

  it("disables title regeneration while one is in flight", () => {
    const item = buildThreadActionMenuItems({ ...baseState, isRegeneratingTitle: true }).find(
      (candidate) => candidate.id === "regenerate-title",
    );
    expect(item).toMatchObject({ label: "Regenerating…", disabled: true });
  });

  it("offers a hinted regeneration next to the plain one and disables both together", () => {
    const ids = buildThreadActionMenuItems(baseState).map((candidate) => candidate.id);
    expect(ids.indexOf("regenerate-title-hint")).toBe(ids.indexOf("regenerate-title") + 1);
    const busy = buildThreadActionMenuItems({ ...baseState, isRegeneratingTitle: true }).find(
      (candidate) => candidate.id === "regenerate-title-hint",
    );
    expect(busy).toMatchObject({ disabled: true });
  });

  it("marks delete as destructive and keeps it last", () => {
    const items = buildThreadActionMenuItems({ ...baseState, branch: "main" });
    expect(items.at(-1)).toMatchObject({ id: "delete", destructive: true });
  });
  it("offers one archive action: the shelf when supported, else the old archive", () => {
    const shelf = buildThreadActionMenuItems(baseState);
    expect(shelf.filter((item) => item.label === "Archive chat").map((item) => item.id)).toEqual([
      "settle",
    ]);
    expect(shelf.some((item) => item.id === "archive")).toBe(false);
  });

  it("offers the old archive right before delete on servers without the shelf", () => {
    const items = buildThreadActionMenuItems(noShelfState);
    const archiveItem = items.at(-2);
    expect(archiveItem?.id).toBe("archive");
    expect(archiveItem?.icon).toBe("archive");
    expect(archiveItem?.separatorBefore).toBe(true);
    expect(archiveItem?.destructive).toBeFalsy();
    expect(items.at(-1)?.id).toBe("delete");
  });

  it("keeps archive available even when the environment lacks every other capability", () => {
    expect(
      ids({
        ...baseState,
        supports: {
          settlement: false,
          autoSettleOptOut: false,
          snooze: false,
          pinning: false,
          starring: false,
          titleRegeneration: false,
        },
      }),
    ).toContain("archive");
  });

  it("disables archive while the thread is running", () => {
    const archiveItem = buildThreadActionMenuItems({ ...noShelfState, isRunning: true }).find(
      (item) => item.id === "archive",
    );
    expect(archiveItem?.disabled).toBe(true);
  });
});

describe("buildDraftActionMenuItems", () => {
  it("offers only the copy values the draft has", () => {
    const items = buildDraftActionMenuItems({ hasPath: false, hasBranch: true, hasProject: true });
    expect(items[0]).toMatchObject({ id: "copy", disabled: false });
    expect(items[0]?.children?.map((item) => item.id)).toEqual(["copy-branch"]);

    const noCopy = buildDraftActionMenuItems({
      hasPath: false,
      hasBranch: false,
      hasProject: true,
    });
    expect(noCopy[0]).toMatchObject({ id: "copy", disabled: true, children: [] });
  });

  it("drops project settings without a project and keeps discard last", () => {
    const items = buildDraftActionMenuItems({ hasPath: true, hasBranch: false, hasProject: false });
    expect(items.map((item) => item.id)).toEqual(["copy", "discard"]);
    expect(items.at(-1)).toMatchObject({ label: "Discard draft", destructive: true });
  });
});

describe("chat header menu items", () => {
  const header = {
    projectName: "Leonidas AIOS",
    parentTitle: "Plan the week",
    hasGoal: false,
    aiDesktopOpen: false,
  };

  it("leads with the main chat and the project, and holds the goal and AI Desktop", () => {
    const items = buildThreadActionMenuItems({ ...baseState, header });
    expect(items.slice(0, 2).map((item) => item.label)).toEqual([
      "Open main chat: Plan the week",
      "New chat in Leonidas AIOS",
    ]);
    expect(items.find((item) => item.id === "goal")?.label).toBe("Set a goal…");
    expect(items.find((item) => item.id === "ai-desktop")?.label).toBe("Show AI Desktop");
  });

  it("names the goal and AI Desktop by their state", () => {
    const items = buildThreadActionMenuItems({
      ...baseState,
      header: { ...header, hasGoal: true, aiDesktopOpen: true },
    });
    expect(items.find((item) => item.id === "goal")?.label).toBe("Change the goal…");
    expect(items.find((item) => item.id === "ai-desktop")?.label).toBe("Hide AI Desktop");
  });

  it("leaves out what the chat does not have, and the sidebar gets none of it", () => {
    const empty = { projectName: null, parentTitle: null, hasGoal: null, aiDesktopOpen: null };
    const header = ["open-parent-chat", "new-chat-in-project", "goal", "ai-desktop"];
    expect(ids({ ...baseState, header: empty }).filter((id) => header.includes(id))).toEqual([]);
    expect(ids(baseState).filter((id) => header.includes(id))).toEqual([]);
  });

  it("keeps navigation and AI Desktop for read-only clients, not the goal", () => {
    const items = buildThreadActionMenuItems({ ...baseState, canOperate: false, header });
    const disabled = (id: string) => items.find((item) => item.id === id)?.disabled === true;
    expect(disabled("open-parent-chat")).toBe(false);
    expect(disabled("new-chat-in-project")).toBe(false);
    expect(disabled("ai-desktop")).toBe(false);
    expect(disabled("goal")).toBe(true);
  });
});
