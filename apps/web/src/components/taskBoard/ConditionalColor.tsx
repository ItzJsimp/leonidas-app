import { PaintBucketIcon, PlusIcon, Trash2Icon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Switch } from "~/components/ui/switch";
import { cn } from "~/lib/utils";
import {
  MAX_COLOR_RULES,
  MAX_RULE_VALUE,
  needsValue,
  RULE_COLORS,
  RULE_OPERATORS,
  RULE_PROPERTIES,
  SWATCH,
  type ColorRule,
  type RuleOperator,
  type RuleProperty,
} from "./colorRules.logic";
import type { TasksPrefs } from "./tasksPage.logic";

const FIELD =
  "h-8 min-w-0 cursor-pointer rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11";

function RuleEditor(props: {
  readonly rule: ColorRule;
  readonly index: number;
  readonly properties: ReadonlyArray<readonly [RuleProperty, string]>;
  readonly onChange: (next: ColorRule) => void;
  readonly onRemove: () => void;
}) {
  const { rule, index } = props;
  const name = `Rule ${index + 1}`;
  return (
    <fieldset className="flex flex-col gap-2 border-t border-border pt-2">
      <legend className="sr-only">{name}</legend>
      <div className="flex gap-1.5">
        <select
          aria-label={`${name} property`}
          className={cn(FIELD, "flex-1")}
          value={rule.property}
          onChange={(event) =>
            props.onChange({ ...rule, property: event.target.value as RuleProperty })
          }
        >
          {props.properties.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label={`${name} condition`}
          className={cn(FIELD, "flex-1")}
          value={rule.operator}
          onChange={(event) =>
            props.onChange({ ...rule, operator: event.target.value as RuleOperator })
          }
        >
          {RULE_OPERATORS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label={`Delete ${name.toLowerCase()}`}
          className="pointer-coarse:size-11"
          onClick={props.onRemove}
        >
          <Trash2Icon aria-hidden />
        </Button>
      </div>
      {needsValue(rule.operator) ? (
        <Input
          size="sm"
          aria-label={`${name} value`}
          placeholder="Value"
          maxLength={MAX_RULE_VALUE}
          value={rule.value}
          onChange={(event) => props.onChange({ ...rule, value: event.target.value })}
        />
      ) : null}
      <div role="group" aria-label={`${name} color`} className="flex flex-wrap gap-1">
        {RULE_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={color}
            aria-pressed={rule.color === color}
            onClick={() => props.onChange({ ...rule, color })}
            className="grid size-6 cursor-pointer place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:size-11"
          >
            <span
              className={cn(
                "size-5 rounded-sm border border-input",
                SWATCH[color],
                rule.color === color && "border-foreground",
              )}
            />
          </button>
        ))}
      </div>
      <div role="group" aria-label={`${name} applies to`} className="flex gap-1.5">
        {(["row", "property"] as const).map((scope) => (
          <Button
            key={scope}
            size="sm"
            variant={rule.scope === scope ? "secondary" : "ghost-muted"}
            aria-pressed={rule.scope === scope}
            className="flex-1 pointer-coarse:min-h-11"
            onClick={() => props.onChange({ ...rule, scope })}
          >
            {scope === "row" ? "Entire row" : "Property only"}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

/** The view's color rules: a switch, then one editor for each rule. */
export function ConditionalColor(props: {
  readonly prefs: TasksPrefs;
  readonly onPrefsChange: (patch: Partial<TasksPrefs>) => void;
  readonly customColumns: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly narrow: boolean;
}) {
  const { colorOn, colorRules } = props.prefs;
  const properties: ReadonlyArray<readonly [RuleProperty, string]> = [
    ...RULE_PROPERTIES,
    ...props.customColumns.map((column) => [column.id as RuleProperty, column.label] as const),
  ];
  const change = (rules: ReadonlyArray<ColorRule>) => props.onPrefsChange({ colorRules: rules });
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size={props.narrow ? "icon-lg" : "icon-sm"}
            aria-label="Conditional color"
            title="Conditional color"
            className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          />
        }
      >
        <PaintBucketIcon aria-hidden />
      </PopoverTrigger>
      <PopoverPopup align="end" width="sm">
        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
          <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium">
            Conditional color
            <Switch
              checked={colorOn}
              onCheckedChange={(next) => props.onPrefsChange({ colorOn: next })}
            />
          </label>
          {colorOn ? (
            <>
              {colorRules.map((rule, index) => (
                <RuleEditor
                  // The rules have no id; their place in the list is their identity.
                  // oxlint-disable-next-line react/no-array-index-key
                  key={index}
                  rule={rule}
                  index={index}
                  properties={properties}
                  onChange={(next) =>
                    change(colorRules.map((item, at) => (at === index ? next : item)))
                  }
                  onRemove={() => change(colorRules.filter((_, at) => at !== index))}
                />
              ))}
              <Button
                size="sm"
                variant="outline"
                className="pointer-coarse:min-h-11"
                disabled={colorRules.length >= MAX_COLOR_RULES}
                onClick={() =>
                  change([
                    ...colorRules,
                    {
                      property: "status",
                      operator: "is",
                      value: "",
                      color: "blue",
                      scope: "row",
                    },
                  ])
                }
              >
                <PlusIcon aria-hidden />
                Add color rule
              </Button>
            </>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
