// Conditional color: a rule tints a task's row, or one of its properties, when a value matches.
import type { TaskBoardTeamMember } from "@t3tools/contracts";

import { ownerOf } from "./owner.logic";
import { priorityLabel, statusLabel, type TaskView } from "./taskBoard.logic";
import { isCustomColumn, type CustomColumn } from "./taskColumns.logic";

export const RULE_OPERATORS = [
  ["is", "is"],
  ["is_not", "is not"],
  ["contains", "contains"],
  ["not_contains", "does not contain"],
  ["starts_with", "starts with"],
  ["ends_with", "ends with"],
  ["is_empty", "is empty"],
  ["is_not_empty", "is not empty"],
] as const;
export type RuleOperator = (typeof RULE_OPERATORS)[number][0];

export const RULE_COLORS = [
  "green",
  "blue",
  "purple",
  "pink",
  "orange",
  "red",
  "yellow",
  "brown",
  "gray",
  "black",
] as const;
export type RuleColor = (typeof RULE_COLORS)[number];

export const RULE_PROPERTIES = [
  ["title", "Title"],
  ["status", "Status"],
  ["priority", "Priority"],
  ["project", "Project"],
  ["owner", "Owner"],
  ["due", "Due"],
  ["gates", "Gates"],
] as const;
export type RuleProperty = (typeof RULE_PROPERTIES)[number][0] | CustomColumn;

export type ColorRule = {
  readonly property: RuleProperty;
  readonly operator: RuleOperator;
  readonly value: string;
  readonly color: RuleColor;
  readonly scope: "row" | "property";
};

/** A saved view keeps the rules in a 2000 character string, so both limits stay small. */
export const MAX_COLOR_RULES = 10;
export const MAX_RULE_VALUE = 60;

export const DEFAULT_COLOR_RULES: ReadonlyArray<ColorRule> = [
  { property: "priority", operator: "is", value: "Critical", color: "red", scope: "row" },
  { property: "priority", operator: "is", value: "High", color: "orange", scope: "row" },
];

export const NO_COLOR_RULES: ReadonlyArray<ColorRule> = [];

export const needsValue = (operator: RuleOperator) =>
  operator !== "is_empty" && operator !== "is_not_empty";

/** Saved rules. A missing list gives the defaults; a bad entry is dropped; an empty list stays empty. */
export function parseColorRules(value: unknown): ReadonlyArray<ColorRule> {
  if (!Array.isArray(value)) return DEFAULT_COLOR_RULES;
  return value
    .flatMap((entry): ColorRule[] => {
      const rule = (entry ?? {}) as Record<string, unknown>;
      const property = rule.property;
      const known = isCustomColumn(property) || RULE_PROPERTIES.some(([id]) => id === property);
      const operator = RULE_OPERATORS.find(([id]) => id === rule.operator)?.[0];
      const color = RULE_COLORS.find((name) => name === rule.color);
      if (!known || !operator || !color || typeof rule.value !== "string") return [];
      return [
        {
          property: property as RuleProperty,
          operator,
          value: rule.value.slice(0, MAX_RULE_VALUE),
          color,
          scope: rule.scope === "property" ? "property" : "row",
        },
      ];
    })
    .slice(0, MAX_COLOR_RULES);
}

export function ruleMatches(rule: ColorRule, text: string): boolean {
  const have = text.trim().toLowerCase();
  if (rule.operator === "is_empty") return have === "";
  if (rule.operator === "is_not_empty") return have !== "";
  const want = rule.value.trim().toLowerCase();
  // A rule the user has not finished colors nothing.
  if (want === "") return false;
  switch (rule.operator) {
    case "is":
      return have === want;
    case "is_not":
      return have !== want;
    case "contains":
      return have.includes(want);
    case "not_contains":
      return !have.includes(want);
    case "starts_with":
      return have.startsWith(want);
    case "ends_with":
      return have.endsWith(want);
  }
}

/** A property as the words the user sees, which is what a rule compares. */
function propertyText(
  task: TaskView,
  property: RuleProperty,
  projectName: string | null,
  team: ReadonlyArray<TaskBoardTeamMember>,
): string {
  switch (property) {
    case "title":
      return task.title;
    case "status":
      return statusLabel(task.status);
    case "priority":
      return priorityLabel(task.priority);
    case "project":
      return projectName ?? "";
    case "owner":
      return ownerOf(task, team) ?? "";
    case "due":
      return task.due ?? "";
    case "gates":
      return task.checklist?.total ? `${task.checklist.done}/${task.checklist.total}` : "";
    default: {
      const value = task.props?.[property];
      return Array.isArray(value) ? value.join(", ") : String(value ?? "");
    }
  }
}

export type TaskColors = {
  readonly row: RuleColor | null;
  readonly properties: Readonly<Partial<Record<RuleProperty, RuleColor>>>;
};

/** The first matching rule wins for the row, and for each property. */
export function taskColors(
  rules: ReadonlyArray<ColorRule>,
  task: TaskView,
  projectName: string | null,
  team: ReadonlyArray<TaskBoardTeamMember>,
): TaskColors {
  let row: RuleColor | null = null;
  const properties: Partial<Record<RuleProperty, RuleColor>> = {};
  for (const rule of rules) {
    if (!ruleMatches(rule, propertyText(task, rule.property, projectName, team))) continue;
    if (rule.scope === "row") row ??= rule.color;
    else properties[rule.property] ??= rule.color;
  }
  return { row, properties };
}

/** Page background per color. Written out so the class scanner finds each one. */
export const ROW_TINT: Record<RuleColor, string> = {
  green: "bg-green-500/10",
  blue: "bg-blue-500/10",
  purple: "bg-violet-500/10",
  pink: "bg-pink-500/10",
  orange: "bg-orange-500/10",
  red: "bg-red-500/12",
  yellow: "bg-yellow-500/10",
  brown: "bg-amber-900/25",
  gray: "bg-neutral-500/15",
  black: "bg-black/30",
};

export const SWATCH: Record<RuleColor, string> = {
  green: "bg-green-500/60",
  blue: "bg-blue-500/60",
  purple: "bg-violet-500/60",
  pink: "bg-pink-500/60",
  orange: "bg-orange-500/60",
  red: "bg-red-500/60",
  yellow: "bg-yellow-500/60",
  brown: "bg-amber-900",
  gray: "bg-neutral-500/60",
  black: "bg-black",
};

/** The row background for one task, or nothing. */
export function rowTint(
  rules: ReadonlyArray<ColorRule>,
  task: TaskView,
  projectName: string | null,
  team: ReadonlyArray<TaskBoardTeamMember>,
): string | undefined {
  const { row } = taskColors(rules, task, projectName, team);
  return row ? ROW_TINT[row] : undefined;
}
