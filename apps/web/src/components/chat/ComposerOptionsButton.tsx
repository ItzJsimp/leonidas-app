import { SlidersHorizontalIcon } from "lucide-react";
import { memo } from "react";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Opens and closes the row under the message box: folder, branch, access and reply style. */
export const ComposerOptionsButton = memo(function ComposerOptionsButton(props: {
  readonly open: boolean;
  readonly fullAccess: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  // The open row names the access itself.
  const warn = props.fullAccess && !props.open;
  const label = warn ? "Chat options, full access is on" : "Chat options";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant={warn ? "ghost-warning" : "ghost"}
            size="icon-sm"
            aria-label={label}
            aria-expanded={props.open}
            data-composer-options-button=""
            className="max-sm:size-11"
            data-pressed={props.open ? "" : undefined}
            // Keeps the phone keyboard and the caret where they are.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => props.onOpenChange(!props.open)}
          />
        }
      >
        <SlidersHorizontalIcon />
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
});
