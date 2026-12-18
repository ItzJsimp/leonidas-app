import type { ServerProviderSkill } from "@t3tools/contracts";
import { resolveProviderSkillSourceKind } from "@t3tools/client-runtime/providerSkills";
import { StarIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/**
 * A skill from a project or the user that carries a job tag replaced the bundled core skill of
 * that name. Only core skills have job tags today.
 * shortcut: no core name list on the web, so the job tag stands in for it; move to a list when
 * non-core skills get job tags.
 */
export function replacesCoreSkill(skill: ServerProviderSkill): boolean {
  if (!skill.job) return false;
  const kind = resolveProviderSkillSourceKind(skill);
  return kind === "project" || kind === "personal" || kind === "repo";
}

/**
 * The inside of one skill row, shared by the plus menu list and the `/` and `$` menus so a skill
 * looks the same everywhere: name, short description, a "Manual" tag for skills only the user
 * starts, and a badge only when a project or user skill replaces a core one.
 */
export function SkillRowContent(props: {
  skill: ServerProviderSkill;
  /** Replaces the skill's own short description, for a menu that words it itself. */
  description?: string;
  /** Shown before the name, for example "/skill:" in the slash menu. */
  namePrefix?: string;
  /** Shows the star button when set. */
  starred?: boolean;
  onToggleStar?: () => void;
}) {
  const { skill } = props;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span className="min-w-0 max-w-[45%] shrink-0 truncate font-sans text-xs font-medium">
        {props.namePrefix ? <span className="text-secondary-label">{props.namePrefix}</span> : null}
        {skill.displayName?.trim() || skill.name}
      </span>
      <span className="min-w-0 flex-1 truncate text-left text-secondary-label text-xs">
        {props.description ?? skill.shortDescription ?? skill.description ?? skill.name}
      </span>
      {skill.userInvocationOnly ? (
        <Tooltip>
          <TooltipTrigger render={<span className="shrink-0 text-secondary-label text-xs" />}>
            Manual
          </TooltipTrigger>
          <TooltipPopup>You start this skill. The agent never picks it.</TooltipPopup>
        </Tooltip>
      ) : null}
      {replacesCoreSkill(skill) ? (
        <Badge className="shrink-0" variant="secondary">
          Project
        </Badge>
      ) : null}
      {props.onToggleStar ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={props.starred ? `Unstar ${skill.name}` : `Star ${skill.name}`}
          aria-pressed={props.starred === true}
          className={cn(
            "shrink-0 rounded p-0.5 hover:text-foreground",
            props.starred ? "text-foreground" : "text-secondary-label",
          )}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            props.onToggleStar?.();
          }}
        >
          <StarIcon
            aria-hidden="true"
            className={cn("size-3.5", props.starred ? "fill-current" : "")}
          />
        </button>
      ) : null}
    </span>
  );
}
