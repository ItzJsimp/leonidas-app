import type { TaskBoardTaskPriority, TaskBoardTaskStatus } from "@t3tools/contracts";
import {
  checkNewCard,
  doneWhenSection,
  type CreateCheckResult,
} from "@t3tools/shared/taskCreateCheck";

import { taskProjectSlug } from "./tasksPage.logic";

export const NO_PROJECT = "__no-project__";
export const NEW_PROJECT = "__new-project__";

/** One unsaved task. The page holds it while the draft is open; nothing reaches disk before Create. */
export interface TaskDraft {
  readonly title: string;
  readonly context: string;
  readonly status: TaskBoardTaskStatus;
  readonly priority: TaskBoardTaskPriority;
  readonly projectSlug: string;
  readonly newProject: string;
  /** The owner's name, or "" for anyone. */
  readonly assignee: string;
  /** A `YYYY-MM-DD` date, or "". */
  readonly due: string;
  /** The Done-when items. The last one is always a blank row for the next item. */
  readonly items: ReadonlyArray<string>;
}

/** A new draft. The project of the open section comes first, as the view's filter would set it. */
export function newDraft(defaultSlug: string | null): TaskDraft {
  return {
    title: "",
    context: "",
    status: "todo",
    priority: "medium",
    projectSlug: defaultSlug ?? NO_PROJECT,
    newProject: "",
    assignee: "",
    due: "",
    items: [""],
  };
}

/** Keeps exactly one blank row at the end of the items. Blank rows in the middle stay. */
export function withTrailingBlank(items: ReadonlyArray<string>): ReadonlyArray<string> {
  const kept = [...items];
  while (kept.length > 0 && kept.at(-1)!.trim() === "") kept.pop();
  return [...kept, ""];
}

/** A draft with text asks before it closes. Defaults alone do not count. */
export function draftHasText(draft: TaskDraft): boolean {
  return (
    draft.title.trim() !== "" ||
    draft.context.trim() !== "" ||
    draft.newProject.trim() !== "" ||
    draft.items.some((item) => item.trim() !== "")
  );
}

export interface DraftCheck {
  readonly result: CreateCheckResult;
  /** One entry per row of `items`: true testable, false not testable, null blank. */
  readonly flags: ReadonlyArray<boolean | null>;
  readonly filled: number;
  readonly untestable: number;
}

/** Runs the shared create check on the draft, so the footer and the server give the same answer. */
export function draftCheck(draft: TaskDraft): DraftCheck {
  const filled = draft.items.map((item) => item.trim()).filter(Boolean);
  const result = checkNewCard({ title: draft.title, description: doneWhenSection(filled) });
  let next = 0;
  const flags = draft.items.map((item) =>
    item.trim() === "" ? null : (result.claims[next++]?.testable ?? null),
  );
  return {
    result,
    flags,
    filled: filled.length,
    untestable: flags.filter((f) => f === false).length,
  };
}

export function draftCanSubmit(draft: TaskDraft): boolean {
  if (draft.title.trim() === "") return false;
  if (draft.projectSlug !== NEW_PROJECT) return true;
  const slug = taskProjectSlug(draft.newProject);
  return slug.length > 0 && slug !== "general";
}

/** The create fields for the draft. The caller adds the workspace scope. */
export function draftInput(draft: TaskDraft, override: boolean) {
  const slug =
    draft.projectSlug === NO_PROJECT
      ? null
      : draft.projectSlug === NEW_PROJECT
        ? taskProjectSlug(draft.newProject)
        : draft.projectSlug;
  return {
    title: draft.title.trim(),
    ...(draft.context.trim() ? { description: draft.context.trim() } : {}),
    status: draft.status,
    priority: draft.priority,
    assignee: draft.assignee || null,
    due: draft.due || null,
    projectSlug: slug,
    gates: draft.items.map((item) => item.trim()).filter(Boolean),
    ...(override ? { overrideCheck: true } : {}),
  };
}
