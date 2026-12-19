import type { TaskBoardSavedView } from "@t3tools/contracts";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { cn } from "~/lib/utils";
import { rovingGroup } from "~/lib/rovingGroup";

import { MAX_SAVED_VIEWS, MAX_VIEW_NAME } from "./savedViews.logic";
import { TAB_CLASS } from "./TaskViewBar";

/** The member's own named views, after the fixed tabs, with a button that saves the current page. */
export function SavedViewTabs(props: {
  readonly views: ReadonlyArray<TaskBoardSavedView>;
  readonly activeId: string | null;
  readonly onPick: (view: TaskBoardSavedView) => void;
  readonly onRemove: (view: TaskBoardSavedView) => void;
  readonly onSave: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const full = props.views.length >= MAX_SAVED_VIEWS;
  return (
    <div className="flex shrink-0 items-stretch">
      {props.views.length > 0 ? (
        <div
          role="tablist"
          ref={rovingGroup}
          aria-label="Your saved views"
          className="flex shrink-0 items-stretch"
        >
          {props.views.map((view) => {
            const selected = props.activeId === view.id;
            return (
              <span key={view.id} className="relative flex items-stretch">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => props.onPick(view)}
                  className={cn(
                    TAB_CLASS,
                    selected
                      ? "pr-8 font-medium text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="max-w-44 truncate">{view.name}</span>
                </button>
                {selected ? (
                  <button
                    type="button"
                    aria-label={`Delete view ${view.name}`}
                    onClick={() => props.onRemove(view)}
                    className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:size-8"
                  >
                    <XIcon aria-hidden className="size-3.5" />
                  </button>
                ) : null}
              </span>
            );
          })}
        </div>
      ) : null}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label="Save this view"
              disabled={full}
              className={cn(TAB_CLASS, "text-muted-foreground hover:text-foreground")}
            />
          }
        >
          <PlusIcon aria-hidden className="size-3.5" />
          <span className="hidden @2xl/tasks:inline">New view</span>
        </PopoverTrigger>
        <PopoverPopup align="start" width="sm">
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              props.onSave(name);
              setName("");
              setOpen(false);
            }}
          >
            <Input
              size="sm"
              autoFocus
              aria-label="View name"
              placeholder="Name this view"
              maxLength={MAX_VIEW_NAME}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" size="sm" variant="outline" disabled={!name.trim()}>
              Save
            </Button>
          </form>
        </PopoverPopup>
      </Popover>
    </div>
  );
}
