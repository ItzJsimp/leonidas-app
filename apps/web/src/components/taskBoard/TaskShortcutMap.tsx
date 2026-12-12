import { KeyboardIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { Switch } from "~/components/ui/switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { SHORTCUT_ROWS } from "./taskShortcuts.logic";

/**
 * The keyboard map. Its switch turns the single-key shortcuts off (WCAG 2.1.4), so a person who
 * dictates or uses a switch device never triggers one by accident.
 */
export function TaskShortcutMap(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly enabled: boolean;
  readonly onEnabledChange: (enabled: boolean) => void;
}) {
  return (
    <Popover open={props.open} onOpenChange={props.onOpenChange}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={<Button variant="ghost" size="icon" aria-label="Keyboard shortcuts" />}
            />
          }
        >
          <KeyboardIcon />
        </TooltipTrigger>
        <TooltipPopup>Keyboard shortcuts</TooltipPopup>
      </Tooltip>
      <PopoverPopup align="end" width="sm">
        <div className="flex flex-col gap-3">
          <PopoverTitle>Keyboard shortcuts</PopoverTitle>
          <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
            <span>
              Single-key shortcuts
              <span className="block text-muted-foreground text-xs">
                Turn off if a letter key fires by accident.
              </span>
            </span>
            <Switch checked={props.enabled} onCheckedChange={props.onEnabledChange} />
          </label>
          <ul className="flex flex-col gap-1.5">
            {SHORTCUT_ROWS.map((row) => {
              const off = !props.enabled && row.alwaysOn !== true;
              return (
                <li
                  key={row.label}
                  className="flex items-center justify-between gap-3 text-sm data-[off=true]:text-muted-foreground"
                  data-off={off}
                >
                  <span className={off ? "line-through" : undefined}>{row.label}</span>
                  <span className="flex gap-1">
                    {row.keys.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
