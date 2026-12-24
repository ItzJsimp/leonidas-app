import type { ReactNode } from "react";

import { Spinner } from "~/components/ui/spinner";
import { Button } from "~/components/ui/button";
import { Toggle } from "~/components/ui/toggle";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { DIFF_SURFACE_THEME_UNSAFE_CSS } from "~/lib/diffRendering";
import { cn } from "~/lib/utils";

export const FILE_SURFACE_SUBHEADER_CLASS =
  "flex h-10 min-h-10 shrink-0 items-center gap-2 border-b border-border/60 bg-background px-3 in-data-[preview-panel-mode=inline]:mb-3 in-data-[preview-panel-mode=inline]:h-7 in-data-[preview-panel-mode=inline]:min-h-7 in-data-[preview-panel-mode=inline]:border-b-transparent";

export const FILE_LINK_REVEAL_ATTRIBUTE = "data-file-link-reveal";

export const FILE_LINK_REVEAL_UNSAFE_CSS = `
  ${DIFF_SURFACE_THEME_UNSAFE_CSS}

  diffs-container {
    --diffs-bg: var(--code-background, var(--background)) !important;
    --diffs-light-bg: var(--code-background, var(--background)) !important;
    --diffs-dark-bg: var(--code-background, var(--background)) !important;
    background-color: var(--code-background, var(--background)) !important;
    color: var(--code-foreground, var(--foreground)) !important;
  }

  /* Tint through --diffs-line-bg, not background-color. The editor paints row
     tints on a layer below its text selection; a background on the row itself
     covers the selection and makes selected text on this line invisible. */
  [${FILE_LINK_REVEAL_ATTRIBUTE}][data-line] {
    --diffs-line-bg: light-dark(
      color-mix(
        in lab,
        var(--diffs-computed-diff-line-bg) 82%,
        var(--diffs-bg-selection-override, var(--diffs-selection-base))
      ),
      color-mix(
        in lab,
        var(--diffs-computed-diff-line-bg) 75%,
        var(--diffs-bg-selection-override, var(--diffs-selection-base))
      )
    ) !important;
  }

  [${FILE_LINK_REVEAL_ATTRIBUTE}][data-column-number] {
    background-color: light-dark(
      color-mix(
        in lab,
        var(--diffs-computed-diff-line-bg) 75%,
        var(--diffs-bg-selection-number-override, var(--diffs-selection-base))
      ),
      color-mix(
        in lab,
        var(--diffs-computed-diff-line-bg) 60%,
        var(--diffs-bg-selection-number-override, var(--diffs-selection-base))
      )
    ) !important;
    color: var(--diffs-selection-number-fg) !important;
  }
`;

/**
 * Pierre's find panel in house tokens, with phone-size targets on touch screens. Pierre's own
 * rules sit outside its CSS layers, so only `!important` wins over them.
 */
export const FILE_FIND_UNSAFE_CSS = `
  [data-search-panel] [data-editor-widget] {
    --diffs-widget-bg: var(--popover) !important;
    --diffs-widget-fg: var(--popover-foreground) !important;
    --diffs-widget-border: var(--border) !important;
    font-family: var(--font-sans) !important;
    padding: 6px !important;
  }

  [data-search-panel] [data-input-box] input {
    background-color: var(--background) !important;
    border-color: var(--input) !important;
    color: var(--foreground) !important;
  }

  [data-search-panel] :is(input, button):focus-visible {
    outline: 2px solid var(--ring) !important;
    outline-offset: -2px !important;
  }

  [data-search-panel] [data-search-icon][aria-pressed="true"] {
    background-color: var(--accent) !important;
    color: var(--foreground) !important;
  }

  [data-search-panel] [data-matches] {
    color: var(--muted-foreground) !important;
    font-variant-numeric: tabular-nums !important;
  }

  @media (pointer: coarse) {
    [data-search-panel] [data-editor-widget] {
      max-width: calc(100% - 16px) !important;
      margin-inline: auto !important;
    }

    [data-search-panel] [data-search-icon] {
      --diffs-search-icon-size: 44px !important;
    }

    [data-search-panel] [data-search-toggles] [data-search-icon] {
      --diffs-search-icon-size: 36px !important;
    }

    [data-search-panel] [data-search-close] {
      top: 10px !important;
      right: 10px !important;
      transform: none !important;
      background-color: transparent !important;
      color: var(--foreground) !important;
    }

    /* 16px stops iPhone Safari from zooming the page into the field. */
    [data-search-panel] [data-input-box] input {
      font-size: 16px !important;
      line-height: 42px !important;
    }

    [data-search-panel] [data-input-box][data-find] {
      margin-inline-end: 48px !important;
    }

    [data-search-panel] [data-input-box][data-find] input {
      padding-inline-end: 118px !important;
    }
  }
`;

export function FileSurfaceAction(props: {
  readonly label: string;
  readonly pressed?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}) {
  const pressed = props.pressed;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          pressed === undefined ? (
            <Button
              type="button"
              className="shrink-0"
              disabled={props.disabled ?? false}
              onClick={props.onPress}
              aria-label={props.label}
              variant="ghost"
              size="icon-sm"
            >
              {props.children}
            </Button>
          ) : (
            <Toggle
              className="shrink-0"
              pressed={pressed}
              disabled={props.disabled ?? false}
              onPressedChange={props.onPress}
              aria-label={props.label}
              variant="ghost"
              size="sm"
            >
              {props.children}
            </Toggle>
          )
        }
      />
      <TooltipPopup>{props.label}</TooltipPopup>
    </Tooltip>
  );
}

export function FileSurfaceNotice(props: { readonly children: ReactNode }) {
  return (
    <div
      role="status"
      className="shrink-0 border-b border-warning/20 bg-warning-surface px-3 py-1.5 text-2xs text-warning-foreground"
    >
      {props.children}
    </div>
  );
}

export function FileSurfaceLoading(props: { readonly className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading file"
      className={cn(
        "flex min-h-0 flex-1 items-center justify-center text-muted-foreground",
        props.className,
      )}
    >
      <Spinner size="lg" />
    </div>
  );
}

export function FileSurfaceFailure(props: {
  readonly message: string;
  readonly onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-xs leading-relaxed"
    >
      <p className="text-destructive">{props.message}</p>
      {props.onRetry ? (
        <button
          type="button"
          onClick={props.onRetry}
          className="rounded-md border border-input px-2.5 py-1 text-xs text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}
