import { DEFAULT_OWNER_LENS } from "./owner.logic";
import type { TasksPrefs } from "./tasksPage.logic";

/** The local view tabs across the top of the Tasks page. Saved, named views come in Phase 2. */
export type PresetId = "all-open" | "today" | "in-review" | "my-work";

export const PRESETS: ReadonlyArray<{ readonly id: PresetId; readonly label: string }> = [
  { id: "all-open", label: "All open" },
  { id: "today", label: "Today" },
  { id: "in-review", label: "In review" },
  { id: "my-work", label: "My work" },
];

/** Every filter a tab owns; a tab sets all of them so the tabs never stack on one another. */
const CLEAN: Pick<
  TasksPrefs,
  "focus" | "statuses" | "priorities" | "owner" | "sharedOnly" | "includeClosed" | "flag"
> = {
  focus: "all",
  statuses: null,
  priorities: null,
  owner: DEFAULT_OWNER_LENS,
  sharedOnly: false,
  includeClosed: false,
  flag: null,
};

/** The prefs a tab sets. The project scope and the view type stay as the user left them. */
export function presetPrefs(id: PresetId): Partial<TasksPrefs> {
  switch (id) {
    case "all-open":
      return { ...CLEAN };
    case "today":
      return { ...CLEAN, focus: "today" };
    case "in-review":
      return { ...CLEAN, statuses: ["review"] };
    case "my-work":
      return { ...CLEAN, owner: "mine" };
  }
}

/** The tab whose filters match the prefs exactly, or null when the user set their own mix. */
export function activePreset(prefs: TasksPrefs): PresetId | null {
  return (
    PRESETS.find(({ id }) => {
      const want = { ...CLEAN, ...presetPrefs(id) };
      return (
        prefs.focus === want.focus &&
        prefs.owner === want.owner &&
        prefs.sharedOnly === want.sharedOnly &&
        prefs.includeClosed === want.includeClosed &&
        prefs.flag === want.flag &&
        prefs.priorities === want.priorities &&
        JSON.stringify(prefs.statuses) === JSON.stringify(want.statuses)
      );
    })?.id ?? null
  );
}
