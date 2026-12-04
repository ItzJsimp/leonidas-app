import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { SidebarSearchRange } from "./SidebarSearchFilters.logic";

const RANGES: ReadonlyArray<{ readonly value: SidebarSearchRange; readonly label: string }> = [
  { value: "any", label: "Any time" },
  { value: "week", label: "7 days" },
  { value: "month", label: "30 days" },
];

export function SidebarSearchFilters(props: {
  range: SidebarSearchRange;
  onRangeChange: (range: SidebarSearchRange) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Search time range"
      className="mb-1 w-full *:flex-1"
      value={[props.range]}
      onValueChange={(next) => {
        const value = RANGES.find((range) => range.value === next[0])?.value;
        // A pressed toggle cannot be unpressed: ignore the empty value.
        if (value !== undefined) props.onRangeChange(value);
      }}
    >
      {RANGES.map((range) => (
        <Toggle key={range.value} value={range.value}>
          {range.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
