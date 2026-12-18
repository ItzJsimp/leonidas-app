import {
  type ProjectEntry,
  type ProviderDriverKind,
  type PullRequestContextMetadata,
  type ScopedThreadRef,
  type ServerProviderSkill,
  type ServerProviderSlashCommand,
} from "@t3tools/contracts";
import {
  nextSkillMenuView,
  SKILL_MENU_VIEWS,
  type SkillMenuView,
} from "@t3tools/client-runtime/skillMenu";
import {
  BotIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FolderIcon,
  MessagesSquareIcon,
} from "lucide-react";
import { Fragment, memo, useLayoutEffect, useRef } from "react";

import { type ComposerSlashCommand, type ComposerTriggerKind } from "../../composer-logic";
import { cn } from "~/lib/utils";
import { Command, CommandGroup, CommandItem, CommandList } from "../ui/command";
import { PierreEntryIcon } from "./PierreEntryIcon";
import { ComposerBanner } from "./ComposerBanner";
import { Button } from "../ui/button";
import { SkillMenuHints } from "./SkillMenuHints";
import { SkillRowContent } from "./SkillRowContent";
import { resolvePullRequestState } from "../pullRequest/pullRequestPresentation";

export type ComposerCommandItem =
  | {
      id: string;
      type: "subagent";
      name: string;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "path";
      path: string;
      pathKind: ProjectEntry["kind"];
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "slash-command";
      command: ComposerSlashCommand;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "provider-slash-command";
      provider: ProviderDriverKind;
      command: ServerProviderSlashCommand;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "skill";
      provider: ProviderDriverKind;
      skill: ServerProviderSkill;
      /** Header the skill sits under in the menu ("Starred", "Build"...); a header prints when it changes. */
      group?: string;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "skill-folder";
      folder: {
        id: string;
        name: string;
        kind: "custom" | "pack" | "category" | "plugin" | "builtin";
        skillCount: number;
      };
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "skill-folder-back";
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "pull-request";
      pullRequest: PullRequestContextMetadata;
      label: string;
      description: string;
    }
  | {
      id: string;
      type: "thread";
      thread: ScopedThreadRef;
      label: string;
      description: string;
    };

export const ComposerCommandMenu = memo(function ComposerCommandMenu(props: {
  listId: string;
  items: ComposerCommandItem[];
  resolvedTheme: "light" | "dark";
  isLoading: boolean;
  triggerKind: ComposerTriggerKind | null;
  emptyStateText?: string;
  activeItemId: string | null;
  onHighlightedItemChange: (itemId: string | null) => void;
  onSelect: (item: ComposerCommandItem) => void;
  /** Turns on the skill footer (view button, key hints) and the star on each skill row. */
  skillFooter?: {
    view: SkillMenuView;
    onViewChange: (view: SkillMenuView) => void;
    /** True while the user types: results are one ranked list, so the view button hides. */
    searching: boolean;
    starred: ReadonlyArray<string>;
    onToggleStar: (skillName: string) => void;
  };
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!props.activeItemId || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-composer-item-id="${CSS.escape(props.activeItemId)}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [props.activeItemId]);

  return (
    <Command
      autoHighlight={false}
      mode="none"
      onItemHighlighted={(highlightedValue) => {
        props.onHighlightedItemChange(
          typeof highlightedValue === "string" ? highlightedValue : null,
        );
      }}
    >
      <ComposerBanner.Surface
        ref={listRef}
        className="flex min-h-0 w-full flex-col overflow-hidden pb-(--chat-composer-attachment-overlap) **:data-[slot=command-item]:rounded-lg **:data-[slot=scroll-area-scrollbar]:data-[orientation=vertical]:my-4"
        data-composer-command-drawer="true"
      >
        {props.items.length > 0 ? (
          <CommandList
            id={props.listId}
            aria-label={props.triggerKind ? LISTBOX_LABEL_BY_TRIGGER[props.triggerKind] : undefined}
            className="max-h-72 min-h-0 scroll-pb-6"
          >
            <CommandGroup>
              {props.items.map((item, index) => {
                const before = props.items[index - 1];
                const groupHeader =
                  item.type === "skill" &&
                  item.group &&
                  (before?.type !== "skill" || before.group !== item.group)
                    ? item.group
                    : null;
                return (
                  <Fragment key={item.id}>
                    {groupHeader ? (
                      <div
                        role="presentation"
                        className="px-2 pt-2 pb-1 text-secondary-label text-xs first:pt-0"
                      >
                        {groupHeader}
                      </div>
                    ) : null}
                    <ComposerCommandMenuItem
                      optionId={composerSuggestionOptionId(props.listId, item.id)}
                      item={item}
                      triggerKind={props.triggerKind}
                      resolvedTheme={props.resolvedTheme}
                      isActive={props.activeItemId === item.id}
                      onHighlight={props.onHighlightedItemChange}
                      onSelect={props.onSelect}
                      starred={
                        item.type === "skill" && props.skillFooter
                          ? props.skillFooter.starred.includes(item.skill.name)
                          : undefined
                      }
                      onToggleStar={props.skillFooter?.onToggleStar}
                    />
                  </Fragment>
                );
              })}
            </CommandGroup>
          </CommandList>
        ) : (
          <div className="px-5 pt-3.5 pb-7">
            <p className="text-secondary-label text-xs">
              {props.isLoading
                ? props.triggerKind === "skill"
                  ? "Searching skills..."
                  : props.triggerKind === "pull-request"
                    ? "Finding the pull request..."
                    : "Searching the project files..."
                : (props.emptyStateText ??
                  (props.triggerKind === "skill"
                    ? "No skills found. Type / to see the commands."
                    : props.triggerKind === "path"
                      ? "No files or folders match. Change your words and try again."
                      : "No command matches. Change your words and try again."))}
            </p>
          </div>
        )}
        {props.skillFooter && props.items.some((item) => item.type === "skill") ? (
          <div
            className={cn(
              "flex items-center justify-between gap-2 border-t px-3 py-1.5 text-secondary-label text-xs",
              props.skillFooter.searching && "max-sm:hidden",
            )}
          >
            {props.skillFooter.searching ? (
              <span />
            ) : (
              <Button
                size="compact"
                variant="ghost-muted"
                aria-label={`Skill view: ${skillViewLabel(props.skillFooter.view)}. Click for the next view.`}
                // The editor keeps focus, so the menu stays open.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() =>
                  props.skillFooter?.onViewChange(nextSkillMenuView(props.skillFooter.view))
                }
              >
                {skillViewLabel(props.skillFooter.view)}
                <ChevronDownIcon aria-hidden="true" />
              </Button>
            )}
            <SkillMenuHints />
          </div>
        ) : null}
      </ComposerBanner.Surface>
    </Command>
  );
});

const ComposerCommandMenuItem = memo(function ComposerCommandMenuItem(props: {
  optionId: string;
  item: ComposerCommandItem;
  triggerKind: ComposerTriggerKind | null;
  resolvedTheme: "light" | "dark";
  isActive: boolean;
  onHighlight: (itemId: string | null) => void;
  onSelect: (item: ComposerCommandItem) => void;
  starred?: boolean | undefined;
  onToggleStar?: ((skillName: string) => void) | undefined;
}) {
  const pullRequestPresentation =
    props.item.type === "pull-request" ? resolvePullRequestState(props.item.pullRequest) : null;

  return (
    <CommandItem
      render={<div id={props.optionId} />}
      aria-selected={props.isActive}
      value={props.item.id}
      data-composer-item-id={props.item.id}
      active={props.isActive}
      onMouseMove={() => {
        if (!props.isActive) props.onHighlight(props.item.id);
      }}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => {
        props.onSelect(props.item);
      }}
    >
      {props.item.type === "path" ? (
        <PierreEntryIcon
          pathValue={props.item.path}
          kind={props.item.pathKind}
          theme={props.resolvedTheme}
        />
      ) : null}
      {props.item.type === "skill-folder" ? (
        <FolderIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />
      ) : null}
      {props.item.type === "skill-folder-back" ? (
        <ChevronLeftIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />
      ) : null}
      {props.item.type === "subagent" ? (
        <BotIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />
      ) : null}
      {props.item.type === "thread" ? (
        <MessagesSquareIcon aria-hidden="true" className="size-4 shrink-0 text-secondary-label" />
      ) : null}
      {pullRequestPresentation ? (
        <pullRequestPresentation.Icon
          role="img"
          aria-label={pullRequestPresentation.label}
          className={cn("size-4 shrink-0", pullRequestPresentation.toneClassName)}
        />
      ) : null}
      {props.item.type === "skill" ? (
        <SkillRowContent
          skill={props.item.skill}
          description={props.item.description}
          {...(props.triggerKind === "slash-command" ? { namePrefix: "/skill:" } : {})}
          {...(props.onToggleStar
            ? {
                starred: props.starred === true,
                onToggleStar: () => {
                  if (props.item.type === "skill") props.onToggleStar?.(props.item.skill.name);
                },
              }
            : {})}
        />
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="min-w-0 max-w-[45%] shrink-0 truncate font-sans text-xs font-medium">
            {props.item.label}
          </span>
          <span className="min-w-0 flex-1 truncate text-left text-secondary-label text-xs">
            {props.item.description}
          </span>
          {props.item.type === "skill-folder" ? (
            <ChevronRightIcon
              aria-hidden="true"
              className="ms-auto size-4 shrink-0 text-secondary-label"
            />
          ) : null}
        </span>
      )}
    </CommandItem>
  );
});

export function composerSuggestionOptionId(listId: string, itemId: string): string {
  // JSON escapes lone UTF-16 surrogates before URI encoding without losing identity.
  return `${listId}-${encodeURIComponent(JSON.stringify(itemId))}`;
}

const LISTBOX_LABEL_BY_TRIGGER: Record<ComposerTriggerKind, string> = {
  path: "Files and folders",
  "pull-request": "Pull requests",
  "slash-command": "Commands",
  skill: "Skills",
};

function skillViewLabel(view: SkillMenuView): string {
  return SKILL_MENU_VIEWS.find((entry) => entry.id === view)?.short ?? "";
}
