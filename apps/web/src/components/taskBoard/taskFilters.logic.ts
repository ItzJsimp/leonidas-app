import { priorityLabel, statusLabel } from "./taskBoard.logic";
import { DEFAULT_OWNER_LENS } from "./owner.logic";
import type { TasksPrefs } from "./tasksPage.logic";

export type FacetId = "status" | "priority" | "project" | "owner" | "flag" | "shared";

export type FilterFacet = {
  readonly id: FacetId;
  readonly label: string;
  /** What the chip shows after the label. */
  readonly value: string;
  /** The patch that removes this filter. */
  readonly clear: Partial<TasksPrefs>;
};

/** Two names, then "+N": a chip stays short however many values are set. */
export function summarize(values: ReadonlyArray<string>): string {
  const head = values.slice(0, 2).join(", ");
  return values.length > 2 ? `${head} +${values.length - 2}` : head;
}

/**
 * The filters that are set, one per property, for the removable chips. A filter that is not set
 * has no entry, so the chip row stays hidden until the user sets one.
 */
export function activeFacets(
  prefs: TasksPrefs,
  names: {
    readonly project: (slug: string) => string;
    readonly owner: (lens: TasksPrefs["owner"]) => string;
  },
): FilterFacet[] {
  const facets: FilterFacet[] = [];
  if (prefs.projects) {
    facets.push({
      id: "project",
      label: "Project",
      value: summarize(prefs.projects.map(names.project)),
      clear: { projects: null },
    });
  }
  if (prefs.owner !== DEFAULT_OWNER_LENS) {
    facets.push({
      id: "owner",
      label: "Owner",
      value: names.owner(prefs.owner),
      clear: { owner: DEFAULT_OWNER_LENS },
    });
  }
  if (prefs.statuses) {
    facets.push({
      id: "status",
      label: "Status",
      value: summarize(prefs.statuses.map(statusLabel)),
      clear: { statuses: null },
    });
  }
  if (prefs.priorities) {
    facets.push({
      id: "priority",
      label: "Priority",
      value: summarize(prefs.priorities.map(priorityLabel)),
      clear: { priorities: null },
    });
  }
  if (prefs.flag) {
    facets.push({
      id: "flag",
      label: "Flag",
      value: prefs.flag === "stale" ? "Stale" : "No gates",
      clear: { flag: null },
    });
  }
  if (prefs.sharedOnly) {
    facets.push({
      id: "shared",
      label: "Shared",
      value: "Only shared",
      clear: { sharedOnly: false },
    });
  }
  return facets;
}

/** Every filter off, for "Clear". The search text clears from its own box. */
export const NO_FILTERS: Partial<TasksPrefs> = {
  statuses: null,
  priorities: null,
  projects: null,
  owner: DEFAULT_OWNER_LENS,
  sharedOnly: false,
  flag: null,
};
