import type { ReactNode } from "react";

import { Toggle } from "../ui/toggle";

/** Doop Chip: a pill that fills with the foreground colour when on. */
export function ImageChip(props: {
  readonly pressed: boolean;
  readonly onPressedChange: (pressed: boolean) => void;
  readonly children: ReactNode;
}) {
  return (
    <Toggle
      pressed={props.pressed}
      onPressedChange={props.onPressedChange}
      variant="library-filter"
    >
      {props.children}
    </Toggle>
  );
}
