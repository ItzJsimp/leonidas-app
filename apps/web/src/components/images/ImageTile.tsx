import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useArrivingPicture } from "./useArrivingPicture";

export type ImageTileState = "ready" | "bare" | "running" | "queued" | "error";

/** Doop ImageTile: a square picture with an optional caption, a status overlay and an action slot. */
export function ImageTile(props: {
  readonly src: string | null;
  readonly alt?: string;
  /** "bare" hides the caption. "running", "queued" and "error" show the status text, not the picture. */
  readonly state?: ImageTileState;
  readonly caption?: string;
  readonly meta?: string;
  readonly status?: ReactNode;
  readonly selected?: boolean;
  readonly label?: string;
  readonly onOpen?: () => void;
  /** Top right corner. */
  readonly actions?: ReactNode;
  readonly className?: string;
}) {
  const state = props.state ?? "ready";
  const done = state === "ready" || state === "bare";
  const arriving = useArrivingPicture(!done, "size-full object-cover");
  const picture =
    done && props.src ? (
      <img src={props.src} alt={props.alt ?? ""} loading="lazy" decoding="async" {...arriving} />
    ) : null;
  return (
    <figure
      data-state={state}
      className={cn(
        "group/tile relative m-0 aspect-square w-full overflow-hidden rounded-lg border bg-card",
        state === "running" && "bg-surface-raised",
        props.selected && "outline-2 -outline-offset-2 outline-foreground",
        props.className,
      )}
    >
      {props.onOpen && picture ? (
        <button
          type="button"
          onClick={props.onOpen}
          aria-label={props.label ?? "Open picture"}
          aria-pressed={props.selected}
          className="block size-full cursor-pointer outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          {picture}
        </button>
      ) : (
        picture
      )}
      {!done ? (
        <div
          role={state === "error" ? "alert" : undefined}
          className={cn(
            "absolute inset-0 flex items-center justify-center p-3 text-center text-xs font-medium text-muted-foreground",
            state === "error" && "bg-error-surface text-error-foreground",
            state === "running" && "motion-safe:animate-skeleton",
          )}
        >
          {props.status}
        </div>
      ) : null}
      {props.actions ? (
        <div className="absolute top-1.5 right-1.5 flex gap-1">{props.actions}</div>
      ) : null}
      {state !== "bare" && (props.caption || props.meta) ? (
        <figcaption
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 flex justify-between gap-2 px-2 pt-4.5 pb-1.5 text-2xs leading-tight font-medium",
            done
              ? "bg-linear-to-t from-black/70 to-transparent text-white"
              : "text-muted-foreground",
          )}
        >
          <span className="truncate">{props.caption}</span>
          <span className="shrink-0 font-mono opacity-80">{props.meta}</span>
        </figcaption>
      ) : null}
    </figure>
  );
}
