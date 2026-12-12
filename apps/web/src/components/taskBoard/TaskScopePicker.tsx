import type { EnvironmentId } from "@t3tools/contracts";
import { ChevronDownIcon, LayersIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { CapEditor } from "./CapEditor";
import { capBadge, splitRail, type RailEntry, type TaskFocus } from "./tasksPage.logic";

const ALL = "__all__";
const FOCUS_LABELS = { inbox: "Inbox", upcoming: "Upcoming" } as const;

/**
 * The project scope, in the header. One menu replaces the old project rail, so the table keeps
 * the full width. Inbox and Upcoming stay as lists. Projects the user hid sit under "Hidden".
 */
export function TaskScopePicker(props: {
  readonly entries: ReadonlyArray<RailEntry>;
  readonly selectedSlug: string | null;
  readonly focus: TaskFocus;
  readonly hidden: ReadonlyArray<string>;
  /** Null when there is no workspace file to save the hidden list in. */
  readonly onHide: ((slug: string, hide: boolean) => void) | null;
  readonly onSelect: (slug: string | null) => void;
  readonly onFocus: (focus: TaskFocus) => void;
}) {
  const { onSelect, onFocus, onHide } = props;
  const split = splitRail(props.entries, props.hidden);
  const list = props.focus === "inbox" || props.focus === "upcoming" ? props.focus : null;
  const value = list ? `__${list}__` : (props.selectedSlug ?? ALL);
  const current = props.entries.find((entry) => entry.slug === props.selectedSlug);
  const label = list
    ? FOCUS_LABELS[list]
    : props.selectedSlug === null
      ? "All projects"
      : (current?.name ?? "Project");
  const row = (entry: RailEntry) => {
    const badge = capBadge(entry);
    return (
      <MenuRadioItem closeOnClick key={entry.slug} value={entry.slug}>
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        <span
          className={`ml-3 shrink-0 text-xs tabular-nums ${badge?.tone === "full" ? "font-medium text-destructive-foreground" : badge?.tone === "warn" ? "text-warning-foreground" : "text-muted-foreground"}`}
        >
          {badge?.label ?? entry.open}
          {badge?.tone === "full" ? <span className="sr-only"> (project is full)</span> : null}
        </span>
      </MenuRadioItem>
    );
  };
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="outline"
            size="compact"
            aria-label={`Project scope: ${label}`}
            className="max-w-full"
          />
        }
      >
        <LayersIcon />
        <span className="truncate">{label}</span>
        <ChevronDownIcon className="opacity-60" />
      </MenuTrigger>
      <MenuPopup align="start" className="max-h-96 min-w-56">
        <MenuRadioGroup
          value={value}
          onValueChange={(next) => {
            if (next === ALL) onSelect(null);
            else if (next === "__inbox__") onFocus("inbox");
            else if (next === "__upcoming__") onFocus("upcoming");
            else onSelect(next);
          }}
        >
          <MenuRadioItem closeOnClick value={ALL}>
            All projects
          </MenuRadioItem>
          <MenuRadioItem closeOnClick value="__inbox__">
            Inbox
          </MenuRadioItem>
          <MenuRadioItem closeOnClick value="__upcoming__">
            Upcoming
          </MenuRadioItem>
          <MenuSeparator />
          {split.shown.map(row)}
          {split.hidden.length > 0 ? (
            <>
              <MenuSeparator />
              <MenuGroup>
                <MenuGroupLabel>Hidden</MenuGroupLabel>
                {split.hidden.map(row)}
              </MenuGroup>
            </>
          ) : null}
        </MenuRadioGroup>
        {onHide ? (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Show in this list</MenuGroupLabel>
              {props.entries
                .filter((entry) => entry.slug !== "general")
                .map((entry) => (
                  <MenuCheckboxItem
                    key={entry.slug}
                    checked={!props.hidden.includes(entry.slug)}
                    onCheckedChange={(show) => onHide(entry.slug, !show)}
                  >
                    {entry.name}
                  </MenuCheckboxItem>
                ))}
            </MenuGroup>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/**
 * One solid red pill for every project at its open-task cap. It opens the cap popover: why, and a
 * limit editor for each full project. Short text keeps the header from crushing at 390 px.
 */
export function TaskCapPill(props: {
  readonly full: ReadonlyArray<RailEntry>;
  readonly environmentId: EnvironmentId | null;
  readonly onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  if (props.full.length === 0) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            // Solid red with white text. Plain destructive measures 3.5:1 in Graphite, so it is darkened.
            style={{ backgroundColor: "color-mix(in oklch, var(--color-destructive) 85%, black)" }}
            aria-label={`Open-task cap reached in ${props.full.length} ${props.full.length === 1 ? "project" : "projects"}. Details`}
            className="inline-flex h-6 shrink-0 cursor-pointer items-center rounded-full px-2.5 font-medium text-white text-xs outline-none transition-[transform,opacity] duration-100 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:scale-[0.98] motion-reduce:transition-none"
          />
        }
      >
        Cap: {props.full.length} full
      </PopoverTrigger>
      <PopoverPopup align="start" width="md">
        <div className="flex flex-col gap-3">
          <PopoverTitle>Open-task cap</PopoverTitle>
          <p className="text-muted-foreground text-sm">
            These projects hold as many open tasks as they allow. Park or retire a task before you
            add more, or raise the limit.
          </p>
          <ul className="flex flex-col gap-2">
            {props.full.map((entry) => {
              const badge = capBadge(entry);
              return (
                <li key={entry.slug} className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {badge?.label}
                    </span>
                    {entry.cap !== undefined && entry.slug !== "general" ? (
                      <Button
                        size="xs"
                        variant="outline"
                        aria-expanded={editing === entry.slug}
                        onClick={() =>
                          setEditing((now) => (now === entry.slug ? null : entry.slug))
                        }
                      >
                        Change limit
                      </Button>
                    ) : null}
                  </div>
                  {editing === entry.slug && entry.cap !== undefined ? (
                    <CapEditor
                      environmentId={props.environmentId}
                      projectSlug={entry.slug}
                      cap={entry.cap}
                      warn={entry.warn ?? entry.cap}
                      open={entry.capOpen ?? entry.open}
                      saveOn="button"
                      onSaved={() => {
                        setEditing(null);
                        setOpen(false);
                        props.onSaved();
                      }}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
