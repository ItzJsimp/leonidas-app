import type { TaskProperty, TaskPropertyValue } from "@t3tools/contracts";
import { ExternalLinkIcon } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { cn } from "~/lib/utils";
import { ownerPickerItems } from "./owner.logic";
import type { TaskContext } from "./taskBoard.types";
import { CELL_TRIGGER_CLASS, CellChevron } from "./TaskCells";
import { typedProblem, valueList, webLink } from "./taskProperties.logic";

type FaceProps = {
  readonly property: TaskProperty;
  readonly value: TaskPropertyValue | undefined;
  readonly team: TaskContext["team"];
  /** What an empty value shows. The Table leaves it blank. */
  readonly empty?: ReactNode;
};

/** The value as it reads. The static row and the editor share it, so nothing shifts. */
export function PropertyFace({ property, value, team, empty = null }: FaceProps) {
  const items = valueList(value);
  if (property.type === "checkbox") {
    return (
      <Checkbox
        aria-label={property.label}
        checked={items[0] === "true"}
        className="pointer-events-none"
        readOnly
        tabIndex={-1}
      />
    );
  }
  if (items.length === 0) return empty;
  if (property.type === "select" || property.type === "multi_select") {
    return (
      <span className="flex min-w-0 max-w-full gap-1 overflow-hidden">
        {items.map((item) => (
          <Badge key={item} size="sm" variant="secondary" className="min-w-0 shrink">
            <span className="truncate">{item}</span>
          </Badge>
        ))}
      </span>
    );
  }
  const text = items.join(", ");
  return (
    <span className={cn("truncate text-xs", property.type !== "text" && "tabular-nums")}>
      {property.type === "person"
        ? (team.find((member) => (member.slug ?? member.name) === text)?.name ?? text)
        : property.type === "url"
          ? text.replace(/^https?:\/\/(www\.)?/i, "")
          : text}
    </span>
  );
}

const TYPED = { number: "text", url: "url", text: "text", date: "date" } as const;

/** Text, number, link and date: a small popover with one field. Enter saves, Escape cancels. */
function TypedEditor(props: {
  readonly property: TaskProperty;
  readonly value: string;
  readonly trigger: ReactNode;
  readonly triggerClass: string;
  readonly disabled: boolean;
  readonly onChange: (value: string | null) => void;
}) {
  const { property, value } = props;
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const link = property.type === "url" ? webLink(value) : null;
  const save = (text: string) => {
    const next = text.trim();
    // A half-typed date reads as empty, so the browser's own check runs first.
    const found =
      input.current && !input.current.validity.valid && property.type === "date"
        ? "Enter a full date."
        : typedProblem(property.type, next);
    setProblem(found);
    if (found) return;
    setOpen(false);
    if (next !== value) props.onChange(next || null);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setProblem(null);
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`${property.label}: ${value || "empty"}. Change`}
            disabled={props.disabled}
            className={props.triggerClass}
          />
        }
      >
        {props.trigger}
      </PopoverTrigger>
      <PopoverPopup align="start" width="md">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            save(input.current?.value ?? "");
          }}
        >
          <div className="flex items-center gap-2">
            <Input
              ref={input}
              autoFocus
              size="sm"
              type={TYPED[property.type as keyof typeof TYPED]}
              inputMode={property.type === "number" ? "decimal" : undefined}
              aria-label={property.label}
              aria-invalid={problem !== null}
              aria-describedby={problem ? problemId : undefined}
              defaultValue={value}
              maxLength={2000}
            />
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
          {problem ? (
            <p id={problemId} role="alert" className="text-error-foreground text-xs">
              {problem}
            </p>
          ) : null}
          {value ? (
            <div className="flex items-center gap-2">
              {link ? (
                <Button
                  size="sm"
                  variant="outline"
                  render={<a href={link} target="_blank" rel="noopener noreferrer" />}
                >
                  <ExternalLinkIcon aria-hidden />
                  Open link
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="ghost-muted" onClick={() => save("")}>
                Clear
              </Button>
            </div>
          ) : null}
        </form>
      </PopoverPopup>
    </Popover>
  );
}

/** One custom value, edited in place in the Table and in the peek. */
export function PropertyCell(
  props: FaceProps & {
    readonly member: string;
    readonly disabled: boolean;
    readonly onChange: (value: TaskPropertyValue | null) => void;
    /** The peek passes its own full-width trigger look. */
    readonly triggerClass?: string;
  },
) {
  const { property, value, team, disabled, onChange } = props;
  const items = valueList(value);
  // Picks in a multi-select wait here and save once, when the menu closes.
  const [picked, setPicked] = useState<ReadonlyArray<string> | null>(null);
  const triggerClass = props.triggerClass ?? cn(CELL_TRIGGER_CLASS, "min-h-6 w-full");

  if (property.type === "checkbox") {
    return (
      <Checkbox
        aria-label={property.label}
        checked={items[0] === "true"}
        // In the peek the box lines up with the text of the other values.
        className={props.triggerClass ? "mx-2 my-1.5" : undefined}
        disabled={disabled}
        onCheckedChange={(checked) => onChange(checked ? "true" : null)}
      />
    );
  }

  const face = (
    <>
      <PropertyFace property={property} value={picked ?? value} team={team} empty={props.empty} />
      {props.triggerClass ? null : <CellChevron />}
    </>
  );

  if (
    property.type !== "select" &&
    property.type !== "multi_select" &&
    property.type !== "person"
  ) {
    return (
      <TypedEditor
        property={property}
        value={items.join(", ")}
        trigger={face}
        triggerClass={triggerClass}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  const multi = property.type === "multi_select";
  const current = items[0] ?? null;
  const known =
    property.type === "person"
      ? ownerPickerItems(team, team.length === 0 ? props.member : null)
      : (property.options ?? []).map((option) => ({ value: option, label: option }));
  const options =
    current !== null && !multi && !known.some((option) => option.value === current)
      ? [...known, { value: current, label: current }]
      : known;
  return (
    <Menu
      onOpenChange={(open) => {
        if (!multi) return;
        if (open) return setPicked(items);
        if (picked && picked.join("|") !== items.join("|")) {
          onChange(picked.length > 0 ? picked : null);
        }
        setPicked(null);
      }}
    >
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={`${property.label}: ${items.join(", ") || "empty"}. Change`}
            disabled={disabled}
            className={triggerClass}
          />
        }
      >
        {face}
      </MenuTrigger>
      <MenuPopup align="start">
        {multi ? (
          options.map((option) => (
            <MenuCheckboxItem
              key={option.value}
              checked={(picked ?? items).includes(option.value)}
              onCheckedChange={(checked) =>
                setPicked((now) => {
                  const base = now ?? items;
                  // Values keep the order of the options, whatever order they were picked in.
                  return options
                    .map((item) => item.value)
                    .filter((item) => (item === option.value ? checked : base.includes(item)));
                })
              }
            >
              {option.label}
            </MenuCheckboxItem>
          ))
        ) : (
          <MenuRadioGroup
            value={current ?? ""}
            onValueChange={(next) => {
              if (next !== current) onChange(next as string);
            }}
          >
            {options.map((option) => (
              <MenuRadioItem closeOnClick key={option.value} value={option.value}>
                {option.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        )}
        {!multi && current !== null ? (
          <>
            <MenuSeparator />
            <MenuItem onClick={() => onChange(null)}>Clear</MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
