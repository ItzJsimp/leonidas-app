import { describe, expect, it } from "vite-plus/test";

import {
  activeSavedView,
  addSavedView,
  makeSavedView,
  MAX_SAVED_VIEWS,
  removeSavedView,
  savedViewPrefs,
} from "./savedViews.logic";
import { DEFAULT_TASKS_PREFS } from "./tasksPage.logic";

const board = { ...DEFAULT_TASKS_PREFS, view: "board" as const };

describe("saved views", () => {
  it("makes no view from an empty name and trims a long one", () => {
    expect(makeSavedView("   ", board, "a")).toBeNull();
    expect(makeSavedView("x".repeat(80), board, "a")?.name).toHaveLength(40);
  });

  it("restores exactly the settings it saved", () => {
    const view = makeSavedView("Board", board, "a")!;
    expect(savedViewPrefs(view)).toEqual(board);
  });

  it("replaces a view with the same name instead of adding a second tab", () => {
    const first = makeSavedView("Board", board, "a")!;
    const again = makeSavedView("board", { ...board, sharedOnly: true }, "b")!;
    const views = addSavedView([first], again);
    expect(views).toHaveLength(1);
    expect(views[0]!.id).toBe("a");
    expect(savedViewPrefs(views[0]!).sharedOnly).toBe(true);
  });

  it("stops at the server limit and removes by id", () => {
    let views: ReturnType<typeof addSavedView> = [];
    for (let i = 0; i < MAX_SAVED_VIEWS + 5; i++) {
      views = addSavedView(views, makeSavedView(`v${i}`, board, `id${i}`)!);
    }
    expect(views).toHaveLength(MAX_SAVED_VIEWS);
    expect(removeSavedView(views, "id0")).toHaveLength(MAX_SAVED_VIEWS - 1);
  });

  it("marks a view active only while the page still matches it", () => {
    const view = makeSavedView("Board", board, "a")!;
    expect(activeSavedView([view], board)?.id).toBe("a");
    expect(activeSavedView([view], { ...board, sharedOnly: true })).toBeNull();
  });
});
