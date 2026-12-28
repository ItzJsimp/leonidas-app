import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_COLOR_RULES,
  MAX_COLOR_RULES,
  parseColorRules,
  ruleMatches,
  taskColors,
  type ColorRule,
  type RuleOperator,
} from "./colorRules.logic";
import type { TaskView } from "./taskBoard.logic";

const task = {
  title: "Fix the export",
  status: "in_progress",
  priority: "critical",
  props: { x_stage: "Beta" },
} as unknown as TaskView;

const rule = (operator: RuleOperator, value: string): ColorRule => ({
  property: "title",
  operator,
  value,
  color: "blue",
  scope: "row",
});

describe("conditional color", () => {
  it("applies each operator without case", () => {
    const cases: Array<[RuleOperator, string, boolean]> = [
      ["is", "fix the export", true],
      ["is_not", "other", true],
      ["contains", "EXPORT", true],
      ["not_contains", "export", false],
      ["starts_with", "fix", true],
      ["ends_with", "export", true],
      ["is_empty", "", false],
      ["is_not_empty", "", true],
    ];
    for (const [operator, value, expected] of cases) {
      expect(ruleMatches(rule(operator, value), task.title), operator).toBe(expected);
    }
  });

  it("colors nothing for an unfinished rule", () => {
    expect(ruleMatches(rule("is_not", ""), "anything")).toBe(false);
  });

  it("tints a critical row by default, and a property when the rule says so", () => {
    expect(taskColors(DEFAULT_COLOR_RULES, task, null, []).row).toBe("red");
    const onlyStage: ColorRule = {
      property: "x_stage",
      operator: "is",
      value: "beta",
      color: "green",
      scope: "property",
    };
    expect(taskColors([onlyStage], task, null, [])).toEqual({
      row: null,
      properties: { x_stage: "green" },
    });
  });

  it("parses saved rules and drops bad ones", () => {
    expect(parseColorRules(undefined)).toBe(DEFAULT_COLOR_RULES);
    expect(parseColorRules([])).toEqual([]);
    expect(parseColorRules([{ property: "nope" }, rule("is", "a")])).toEqual([rule("is", "a")]);
    expect(parseColorRules(Array(20).fill(rule("is", "a")))).toHaveLength(MAX_COLOR_RULES);
  });
});
