import { SlidersHorizontalIcon } from "lucide-react";
import { type FormEvent, type ReactElement, useState } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

import { BLANK_SEARCH, type SearchFields, searchQuery } from "./mail.logic";

const WITHIN = [
  { value: "", label: "Any time" },
  { value: "1d", label: "1 day" },
  { value: "7d", label: "1 week" },
  { value: "1m", label: "1 month" },
  { value: "1y", label: "1 year" },
] as const;

const TEXT_FIELDS = [
  ["from", "From"],
  ["to", "To"],
  ["subject", "Subject"],
  ["words", "Has the words"],
  ["without", "Doesn't have"],
] as const;

/** The filters button in the search bar: Gmail's search options, turned into search text. */
export function MailSearchOptions(props: {
  readonly onSearch: (query: string) => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<SearchFields>(BLANK_SEARCH);
  const set = (patch: Partial<SearchFields>) => setFields((f) => ({ ...f, ...patch }));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // The popup renders in a portal, but React still bubbles submit to the search bar form.
    event.stopPropagation();
    setOpen(false);
    props.onSearch(searchQuery(fields));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-sm"
            aria-label="Search options"
            className="max-md:size-11"
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden />
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-80" aria-label="Search options">
        <form onSubmit={onSubmit} className="flex flex-col gap-2.5">
          {TEXT_FIELDS.map(([key, label]) => (
            <label key={key} className="flex flex-col gap-1 text-xs text-muted-foreground">
              {label}
              <Input
                size="sm"
                value={fields[key]}
                onChange={(event) => set({ [key]: event.target.value })}
              />
            </label>
          ))}
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            Date within
            <Select
              value={fields.within}
              onValueChange={(value) => set({ within: value ?? "" })}
              items={WITHIN.map((w) => ({ value: w.value, label: w.label }))}
            >
              <SelectTrigger size="sm" aria-label="Date within" className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {WITHIN.map((w) => (
                  <SelectItem key={w.value} value={w.value}>
                    {w.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={fields.hasAttachment}
              onCheckedChange={(on) => set({ hasAttachment: on === true })}
            />
            Has attachment
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost-muted" onClick={() => setFields(BLANK_SEARCH)}>
              Clear
            </Button>
            <Button type="submit">Search</Button>
          </div>
        </form>
      </PopoverPopup>
    </Popover>
  );
}
