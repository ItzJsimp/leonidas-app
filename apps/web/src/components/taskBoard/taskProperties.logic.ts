import type {
  TaskBoardProperties,
  TaskBoardTeamMember,
  TaskProperty,
  TaskPropertyValue,
} from "@t3tools/contracts";

import type { TaskView } from "./taskBoard.logic";
import { isCustomColumn, type CustomColumn } from "./taskColumns.logic";

export const PROPERTY_TYPE_LABELS: Record<TaskProperty["type"], string> = {
  text: "Text",
  number: "Number",
  select: "Select",
  multi_select: "Multi-select",
  date: "Date",
  checkbox: "Checkbox",
  url: "Link",
  person: "Person",
};

export const hasOptions = (type: TaskProperty["type"]) =>
  type === "select" || type === "multi_select";

const NONE: ReadonlyArray<TaskProperty> = [];

export const propertiesOf = (
  byProject: TaskBoardProperties,
  section: string,
): ReadonlyArray<TaskProperty> => byProject[section.toLowerCase()] ?? NONE;

/** A readable name for a value whose project has no definition on this computer. */
const labelFromKey = (key: string) => {
  const words = key.slice(2).replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * What the row or the peek shows for one key: the project's own definition, or read-only text for
 * a teammate's value that this computer has no definition for. Null when the task has neither.
 */
export function shownProperty(
  byProject: TaskBoardProperties,
  task: TaskView,
  key: string,
): { readonly property: TaskProperty; readonly defined: boolean } | null {
  const own = propertiesOf(byProject, task.section).find((item) => item.key === key);
  if (own) return { property: own, defined: true };
  return task.props?.[key] === undefined
    ? null
    : { property: { key, label: labelFromKey(key), type: "text" }, defined: false };
}

/** Every property a task can show, its project's own first. */
export function shownProperties(byProject: TaskBoardProperties, task: TaskView) {
  const own = propertiesOf(byProject, task.section).map((item) => item.key);
  const extra = Object.keys(task.props ?? {}).filter((key) => !own.includes(key));
  return [...own, ...extra].flatMap((key) => shownProperty(byProject, task, key) ?? []);
}

export type CustomColumnInfo = { readonly id: CustomColumn; readonly label: string };

/** The union of the properties in scope, one column per key. `scope` null means every project. */
export function customColumns(
  byProject: TaskBoardProperties,
  tasks: ReadonlyArray<TaskView>,
  scope: ReadonlyArray<string> | null,
): ReadonlyArray<CustomColumnInfo> {
  const inScope = (slug: string) =>
    scope === null || scope.some((item) => item.toLowerCase() === slug.toLowerCase());
  const labels = new Map<CustomColumn, string>();
  const add = (key: string, label: string) => {
    if (isCustomColumn(key) && !labels.has(key)) labels.set(key, label);
  };
  for (const [slug, list] of Object.entries(byProject)) {
    if (inScope(slug)) for (const item of list) add(item.key, item.label);
  }
  for (const task of tasks) {
    if (!task.props || !inScope(task.section)) continue;
    for (const key of Object.keys(task.props)) add(key, labelFromKey(key));
  }
  return [...labels].map(([id, label]) => ({ id, label }));
}

/** The value as a list, for chips and check marks. */
export const valueList = (value: TaskPropertyValue | undefined): ReadonlyArray<string> =>
  value === undefined || value === "" ? [] : typeof value === "string" ? [value] : value;

/** One property as plain card text, such as "Effort M"; null when there is nothing to show. */
export function propertyText(
  property: TaskProperty,
  value: TaskPropertyValue | undefined,
  team: ReadonlyArray<TaskBoardTeamMember>,
): string | null {
  const items = valueList(value);
  if (items.length === 0) return null;
  if (property.type === "checkbox") return items[0] === "true" ? property.label : null;
  const text = items.join(", ");
  if (property.type === "url") return text.replace(/^https?:\/\/(www\.)?/i, "");
  const shown =
    property.type === "person"
      ? (team.find((member) => (member.slug ?? member.name) === text)?.name ?? text)
      : text;
  return `${property.label} ${shown}`;
}

/** Only a web link opens. A shared board can hold any text. */
export const webLink = (value: string): string | null =>
  /^https?:\/\//i.test(value) && URL.canParse(value) ? value : null;

/** Why typed text does not fit the type, or null. The server checks the same rule. */
export function typedProblem(type: TaskProperty["type"], text: string): string | null {
  if (text === "") return null;
  if (type === "number" && !/^-?\d+(\.\d+)?$/.test(text)) return "Enter a number, such as 12.5.";
  if (type === "url" && (webLink(text) === null || /\s/.test(text))) {
    return "Enter a full link that starts with https://.";
  }
  return null;
}
