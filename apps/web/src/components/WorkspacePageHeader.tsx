import type { ComponentPropsWithoutRef } from "react";

import { cn } from "../lib/utils";
import { InMenuBar } from "./menuBar/InMenuBar";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "../workspaceTitlebar";

export function WorkspacePageHeader({
  electron = false,
  reserveNativeControls = electron,
  className,
  ...props
}: ComponentPropsWithoutRef<"header"> & {
  readonly electron?: boolean;
  readonly reserveNativeControls?: boolean;
}) {
  return (
    <InMenuBar>
      <header
        className={cn(
          "flex h-[var(--workspace-topbar-height)]! min-h-[var(--workspace-topbar-height)]! max-h-[var(--workspace-topbar-height)]! shrink-0 items-center gap-3 pl-(--workspace-gutter-start) pr-(--workspace-gutter-end) [[data-panel-animations=true]_&]:motion-safe:transition-[padding-left,padding-right] [[data-panel-animations=true]_&]:motion-safe:duration-(--panel-animation-duration) [[data-panel-animations=true]_&]:motion-safe:ease-out",
          electron && "drag-region",
          reserveNativeControls && "wco:pr-(--workspace-native-controls-inset)",
          // Clears the bell and split toggle the app shell pins to the window corner.
          "[[data-shell-corner]_&]:pr-[calc(var(--workspace-controls-right)+4.5rem)]!",
          COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
          "[[data-menu-bar]_&]:w-full [[data-menu-bar]_&]:bg-transparent",
          className,
        )}
        {...props}
      />
    </InMenuBar>
  );
}
