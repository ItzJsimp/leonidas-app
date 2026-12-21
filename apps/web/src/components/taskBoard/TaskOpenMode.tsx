import { AppWindowIcon, Maximize2Icon, PanelRightIcon, type LucideIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "~/components/ui/menu";
import { OPEN_MODES, type OpenMode } from "./tasksPage.logic";

export const OPEN_MODE_LABELS: Record<OpenMode, string> = {
  side: "Side peek",
  center: "Center peek",
  full: "Full page",
};
const OPEN_MODE_ICONS: Record<OpenMode, LucideIcon> = {
  side: PanelRightIcon,
  center: AppWindowIcon,
  full: Maximize2Icon,
};

/** The three modes as radio items. The view settings submenu and the task header share them. */
export function OpenModeItems(props: {
  readonly value: OpenMode;
  readonly onChange: (mode: OpenMode) => void;
}) {
  return (
    <MenuRadioGroup value={props.value} onValueChange={(mode) => props.onChange(mode as OpenMode)}>
      {OPEN_MODES.map((mode) => {
        const Icon = OPEN_MODE_ICONS[mode];
        return (
          <MenuRadioItem closeOnClick key={mode} value={mode}>
            <Icon aria-hidden />
            {OPEN_MODE_LABELS[mode]}
          </MenuRadioItem>
        );
      })}
    </MenuRadioGroup>
  );
}

/** The mode switch in the open task's header. It saves the mode for the current view. */
export function OpenModeMenu(props: {
  readonly value: OpenMode;
  readonly onChange: (mode: OpenMode) => void;
}) {
  const Icon = OPEN_MODE_ICONS[props.value];
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label={`Open tasks in: ${OPEN_MODE_LABELS[props.value]}`}
          />
        }
      >
        <Icon />
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-40">
        <OpenModeItems value={props.value} onChange={props.onChange} />
      </MenuPopup>
    </Menu>
  );
}
