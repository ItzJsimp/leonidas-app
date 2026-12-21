import { useState } from "react";
import { allowSkillMessage, stopSkillMessage } from "@t3tools/shared/skillBlocks";
import { ChevronDownIcon, ChevronRightIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SkillChipIcon } from "./SkillInlineText";
import { describeSkillUses, type AssistantSkillUse } from "./assistantSkillUses.logic";
import { useSkillUseFeedback, type SkillThumb } from "./useSkillUseFeedback";

const ROW_ICON_BUTTON =
  "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-icon-muted transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:size-11 [&_svg]:size-3.5";
const ROW_TEXT_BUTTON =
  "inline-flex h-6 shrink-0 items-center rounded-md px-2 text-xs text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:h-11";

function ThumbButton(props: {
  readonly label: string;
  readonly thumb: SkillThumb;
  readonly current: SkillThumb | null;
  readonly onPress: () => void;
}) {
  const active = props.current === props.thumb;
  const Icon = props.thumb === "up" ? ThumbsUpIcon : ThumbsDownIcon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={props.label}
            aria-pressed={active}
            onClick={props.onPress}
            className={cn(ROW_ICON_BUTTON, active && "text-state-text")}
          />
        }
      >
        <Icon className={cn(active && "fill-current")} />
      </TooltipTrigger>
      <TooltipPopup>{props.label}</TooltipPopup>
    </Tooltip>
  );
}

function SkillUseRow(props: {
  readonly use: AssistantSkillUse;
  readonly messageId: string;
  readonly threadKey: string;
  readonly onFillMessage: ((text: string) => void) | undefined;
}) {
  const { use } = props;
  const { thumbOf, toggleThumb, isBlocked, setSkillBlocked } = useSkillUseFeedback(
    props.messageId,
    props.threadKey,
  );
  const blocked = isBlocked(use.name);
  const fill = props.onFillMessage;

  if (blocked) {
    return (
      <li className="flex min-h-9 items-center gap-2 px-3 py-1.5 text-xs opacity-75 pointer-coarse:min-h-11">
        <span className="shrink-0 font-medium line-through decoration-icon-muted">{use.name}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          Asked the agent not to use it in this chat
        </span>
        <button
          type="button"
          className={ROW_TEXT_BUTTON}
          aria-label={`Allow ${use.name} again in this chat`}
          onClick={() => {
            setSkillBlocked(use.name, false);
            fill?.(allowSkillMessage(use.name));
          }}
        >
          Undo
        </button>
      </li>
    );
  }

  return (
    <li className="flex min-h-9 items-center gap-2 py-1.5 pr-2 pl-3 text-xs pointer-coarse:min-h-16">
      <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
        <span className="shrink-0 font-medium">{use.name}</span>
        {use.reason ? (
          <span className="min-w-0 text-muted-foreground sm:truncate">{use.reason}</span>
        ) : null}
      </div>
      <ThumbButton
        label="Good pick"
        thumb="up"
        current={thumbOf(use.name)}
        onPress={() => toggleThumb(use.name, "up")}
      />
      <ThumbButton
        label="Wrong pick"
        thumb="down"
        current={thumbOf(use.name)}
        onPress={() => toggleThumb(use.name, "down")}
      />
      {fill ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className={ROW_TEXT_BUTTON}
                aria-label={`Ask the agent to stop using ${use.name} in this chat`}
                onClick={() => {
                  setSkillBlocked(use.name, true);
                  fill(stopSkillMessage(use.name));
                }}
              />
            }
          >
            Stop
          </TooltipTrigger>
          <TooltipPopup>Puts a message in the box. Send it to ask the agent.</TooltipPopup>
        </Tooltip>
      ) : null}
    </li>
  );
}

/**
 * The line under a reply that says which skills the agent loaded and why. Collapsed it is one
 * quiet line. Opened it has a row for each skill, with thumbs and Stop. Stop asks in plain
 * words; it fills the message box and the user sends it, so it works on every provider.
 */
export function AssistantSkillUses(props: {
  readonly uses: ReadonlyArray<AssistantSkillUse>;
  readonly messageId: string;
  readonly threadKey: string;
  readonly onFillMessage?: ((text: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  if (props.uses.length === 0) return null;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className="mt-1.5 min-w-0" data-testid="assistant-skill-uses">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="-ml-1.5 inline-flex h-6 max-w-full items-center gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:h-11"
      >
        <span className="inline-flex size-3.5 shrink-0 items-center text-state-text [&_svg]:size-3.5">
          <SkillChipIcon />
        </span>
        <span className="min-w-0 truncate">{describeSkillUses(props.uses)}</span>
        <Chevron className="size-3.5 shrink-0" aria-hidden="true" />
      </button>
      {open ? (
        <ul className="mt-1 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {props.uses.map((use) => (
            <SkillUseRow
              key={use.name}
              use={use}
              messageId={props.messageId}
              threadKey={props.threadKey}
              onFillMessage={props.onFillMessage}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
