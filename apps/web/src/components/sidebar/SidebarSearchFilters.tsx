import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { SidebarSearchRange, SidebarSearchSort } from "./SidebarSearchFilters.logic";

const RANGES: ReadonlyArray<{ readonly value: SidebarSearchRange; readonly label: string }> = [
  { value: "any", label: "Any time" },
  { value: "week", label: "7 days" },
  { value: "month", label: "30 days" },
];

const SORTS: ReadonlyArray<{ readonly value: SidebarSearchSort; readonly label: string }> = [
  { value: "newest", label: "Newest" },
  { value: "relevance", label: "Relevance" },
];

// A pressed toggle cannot be unpressed: ignore the empty value.
function pick<T extends string>(
  options: ReadonlyArray<{ readonly value: T }>,
  next: ReadonlyArray<unknown>,
): T | undefined {
  return options.find((option) => option.value === next[0])?.value;
}

export function SidebarSearchFilters(props: {
  range: SidebarSearchRange;
  onRangeChange: (range: SidebarSearchRange) => void;
  sort: SidebarSearchSort;
  onSortChange: (sort: SidebarSearchSort) => void;
}) {
  return (
    <div className="mb-1 flex flex-col gap-1">
      <ToggleGroup
        aria-label="Search time range"
        className="w-full *:flex-1"
        value={[props.range]}
        onValueChange={(next) => {
          const value = pick(RANGES, next);
          if (value !== undefined) props.onRangeChange(value);
        }}
      >
        {RANGES.map((range) => (
          <Toggle key={range.value} value={range.value}>
            {range.label}
          </Toggle>
        ))}
      </ToggleGroup>
      <ToggleGroup
        aria-label="Search order"
        className="w-full *:flex-1"
        value={[props.sort]}
        onValueChange={(next) => {
          const value = pick(SORTS, next);
          if (value !== undefined) props.onSortChange(value);
        }}
      >
        {SORTS.map((sort) => (
          <Toggle key={sort.value} value={sort.value}>
            {sort.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}
