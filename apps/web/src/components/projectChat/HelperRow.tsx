import type { EnvironmentId } from "@t3tools/contracts";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { HELPER_STATE, HelperCard, type HelperCardProps } from "./HelperFacts";

/** A helper in the Project chat: who works, how it stands, and a way in. The rest is in its card. */
export function HelperRow(
  props: Omit<HelperCardProps, "children" | "environmentId"> & {
    readonly environmentId: EnvironmentId;
    readonly avatar: ReactNode;
    /** Null for a helper with no chat to open. */
    readonly onOpen: (() => void) | null;
  },
) {
  const { avatar, onOpen, ...card } = props;
  const { title, state } = props.helper;
  const className =
    "flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-left text-sm";
  const content = (
    <>
      {avatar}
      <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      {onOpen ? (
        <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      ) : null}
    </>
  );
  return (
    <HelperCard {...card}>
      {onOpen ? (
        <button
          type="button"
          data-v2-item-type="subagent"
          aria-label={`Open ${title}`}
          aria-description={HELPER_STATE[state].label}
          onClick={onOpen}
          className={`${className} cursor-pointer outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-sm:min-h-11 pointer-coarse:min-h-11`}
        >
          {content}
        </button>
      ) : (
        <div
          data-v2-item-type="subagent"
          aria-description={HELPER_STATE[state].label}
          className={className}
        >
          {content}
        </div>
      )}
    </HelperCard>
  );
}
