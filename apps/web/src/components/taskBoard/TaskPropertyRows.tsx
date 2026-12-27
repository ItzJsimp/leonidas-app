import { useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import {
  ROW_VALUE_CLASS,
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
} from "~/components/ui/select";
import { cn } from "~/lib/utils";

/** Label column about 120 px, then the value. Rows are 44 px tall on a phone. */
export const PROPERTY_ROWS_CLASS =
  "grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1";

export function Empty() {
  return <span className="text-muted-foreground">Empty</span>;
}

/** The owner's initial in a small circle, then the name. */
export function OwnerValue(props: { readonly name: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent font-medium text-xs"
      >
        {props.name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="truncate">{props.name}</span>
    </span>
  );
}

export function PropertyRow(props: { readonly label: ReactNode; readonly children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground text-xs max-sm:min-h-11 max-sm:content-center">
        {props.label}
      </dt>
      <dd className="min-w-0 text-sm">{props.children}</dd>
    </>
  );
}

/** A property that is one of a list. The value shows plain; its select opens in place. */
export function SelectRow(props: {
  readonly label: string;
  readonly value: string;
  readonly items: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  /** What shows for the value. Leave it out to show the item label, or Empty with no value. */
  readonly display?: ReactNode;
  /** The value means nothing is set, so the row shows Empty. */
  readonly empty?: boolean;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
}) {
  const label = props.items.find((item) => item.value === props.value)?.label;
  return (
    <PropertyRow label={props.label}>
      <Select
        value={props.value}
        items={props.items}
        onValueChange={(value) => typeof value === "string" && props.onChange(value)}
      >
        <SelectTrigger size="sm" variant="row" aria-label={props.label} disabled={props.disabled}>
          <span className="min-w-0 flex-1 truncate">
            {props.empty ? <Empty /> : (props.display ?? (label ? label : <Empty />))}
          </span>
        </SelectTrigger>
        <SelectPopup>
          {props.items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </PropertyRow>
  );
}

/** The due date. A click or Enter opens a date field in a popover; Enter saves, Esc cancels. */
export function DateRow(props: {
  readonly label: string;
  /** A `YYYY-MM-DD` string, or empty. */
  readonly value: string;
  readonly display?: ReactNode;
  readonly onCommit: (value: string) => void;
  readonly disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const cancelled = useRef(false);
  const commit = (input: HTMLInputElement) => {
    if (!cancelled.current && input.validity.valid && input.value !== props.value) {
      props.onCommit(input.value);
    }
    setOpen(false);
  };
  return (
    <PropertyRow label={props.label}>
      <Popover
        open={open}
        onOpenChange={(next) => {
          cancelled.current = false;
          setOpen(next);
        }}
      >
        <PopoverTrigger
          disabled={props.disabled}
          render={
            <button
              type="button"
              aria-label={props.label}
              className={cn(
                "inline-flex min-h-7 cursor-pointer items-center border outline-none disabled:pointer-events-none disabled:opacity-64",
                ROW_VALUE_CLASS,
              )}
            />
          }
        >
          <span className="min-w-0 flex-1 truncate text-left">
            {props.display ?? (props.value ? props.value : <Empty />)}
          </span>
        </PopoverTrigger>
        <PopoverPopup align="start">
          <div className="flex items-center gap-2">
            <Input
              autoFocus
              size="sm"
              type="date"
              aria-label={`${props.label} date`}
              defaultValue={props.value}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit(event.currentTarget);
                else if (event.key === "Escape") cancelled.current = true;
              }}
              onBlur={(event) => commit(event.currentTarget)}
            />
            {props.value ? (
              <Button
                variant="ghost-muted"
                size="sm"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  cancelled.current = true;
                  props.onCommit("");
                  setOpen(false);
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
        </PopoverPopup>
      </Popover>
    </PropertyRow>
  );
}
