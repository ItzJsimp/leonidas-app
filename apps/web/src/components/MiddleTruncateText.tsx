import { cn } from "~/lib/utils";

import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";

const TAIL_CHARS = 12;
// Text that ends in a file extension or an email address differs at its end, so the end stays visible.
const DIFFERS_AT_END = /(\.[A-Za-z0-9]{1,6}|@[\w.-]+\.[A-Za-z]{2,})$/;

/** Splits text into a head that may truncate and a tail that stays, or null when end truncation fits. */
export function splitForMiddleTruncation(text: string): readonly [string, string] | null {
  if (!DIFFERS_AT_END.test(text)) return null;
  // Code points, not UTF-16 units, so the split never cuts an emoji in half.
  const chars = Array.from(text);
  if (chars.length <= TAIL_CHARS * 2) return null;
  return [chars.slice(0, -TAIL_CHARS).join(""), chars.slice(-TAIL_CHARS).join("")];
}

/** One line of text with the ellipsis in the middle when the end carries the meaning. Hover shows it all. */
export function MiddleTruncateText({
  text,
  tooltip = text,
  className,
}: {
  readonly text: string;
  /** Text for the hover tooltip, when it should say more than the line does. */
  readonly tooltip?: string;
  readonly className?: string;
}) {
  const parts = splitForMiddleTruncation(text);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span dir="auto" className={cn(parts ? "flex min-w-0" : "block truncate", className)} />
        }
      >
        {parts ? (
          <>
            <span className="min-w-0 truncate">{parts[0]}</span>
            <span className="shrink-0 whitespace-pre">{parts[1]}</span>
          </>
        ) : (
          text
        )}
      </TooltipTrigger>
      <TooltipPopup side="top" className="max-w-80 [overflow-wrap:anywhere]">
        {tooltip}
      </TooltipPopup>
    </Tooltip>
  );
}
