import type { TaskBoardSavedView } from "@t3tools/contracts";

import { parseTasksPrefs, type TasksPrefs } from "./tasksPage.logic";

export const MAX_SAVED_VIEWS = 30;
export const MAX_VIEW_NAME = 40;

/** A new view holding the page's current settings, or null when the name is empty. */
export function makeSavedView(
  name: string,
  prefs: TasksPrefs,
  id: string,
): TaskBoardSavedView | null {
  const trimmed = name.trim().slice(0, MAX_VIEW_NAME);
  // The manual order is this device's, so a view neither saves nor restores it.
  const { ranks: _ranks, ...kept } = prefs;
  return trimmed ? { id, name: trimmed, prefs: JSON.stringify(kept) } : null;
}

/** Adds the view, or replaces the one with the same name so saving twice never duplicates a tab. */
export function addSavedView(
  views: ReadonlyArray<TaskBoardSavedView>,
  view: TaskBoardSavedView,
): ReadonlyArray<TaskBoardSavedView> {
  const same = views.find((item) => item.name.toLowerCase() === view.name.toLowerCase());
  const next = same
    ? views.map((item) => (item === same ? { ...view, id: same.id } : item))
    : [...views, view];
  return next.slice(0, MAX_SAVED_VIEWS);
}

export const removeSavedView = (views: ReadonlyArray<TaskBoardSavedView>, id: string) =>
  views.filter((item) => item.id !== id);

/** The settings a view restores. The page's own parser cleans anything out of date. */
export const savedViewPrefs = (view: TaskBoardSavedView): TasksPrefs => parseTasksPrefs(view.prefs);

/** The view the page is showing right now, if its settings still match one exactly. */
export function activeSavedView(
  views: ReadonlyArray<TaskBoardSavedView>,
  prefs: TasksPrefs,
): TaskBoardSavedView | null {
  const now = JSON.stringify({ ...prefs, ranks: {} });
  return views.find((view) => JSON.stringify(savedViewPrefs(view)) === now) ?? null;
}
