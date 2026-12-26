import { ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { HelpText } from "./catalogBadges";
import { formatSeconds } from "./images.logic";
import type { GalleryItem } from "./imageTypes";
import { Hint } from "./Hint";

const ZOOMS = [1, 1.5, 2, 3, 4];

/** 2 to 4 pictures side by side. Zoom and scroll move all panes together. */
export function CompareDialog(props: {
  readonly items: ReadonlyArray<GalleryItem>;
  readonly imageUrl: (item: GalleryItem) => string | null;
  readonly onClose: () => void;
}) {
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoom = ZOOMS[zoomIndex] ?? 1;
  const panes = useRef<Array<HTMLDivElement | null>>([]);
  const syncing = useRef(false);
  const sync = (from: number) => {
    if (syncing.current) return;
    const source = panes.current[from];
    if (!source) return;
    syncing.current = true;
    const x = source.scrollLeft / Math.max(1, source.scrollWidth - source.clientWidth);
    const y = source.scrollTop / Math.max(1, source.scrollHeight - source.clientHeight);
    panes.current.forEach((pane, index) => {
      if (!pane || index === from) return;
      pane.scrollLeft = x * (pane.scrollWidth - pane.clientWidth);
      pane.scrollTop = y * (pane.scrollHeight - pane.clientHeight);
    });
    requestAnimationFrame(() => {
      syncing.current = false;
    });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup className="h-[92dvh] w-[96vw] max-w-[96vw]">
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2 pe-10">
            <DialogTitle className="flex-1">Compare {props.items.length} pictures</DialogTitle>
            <Hint tip="Zoom out">
              <Button
                size="icon"
                variant="outline"
                aria-label="Zoom out"
                disabled={zoomIndex === 0}
                onClick={() => setZoomIndex((value) => Math.max(0, value - 1))}
              >
                <ZoomOutIcon />
              </Button>
            </Hint>
            <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>
            <Hint tip="Zoom in">
              <Button
                size="icon"
                variant="outline"
                aria-label="Zoom in"
                disabled={zoomIndex === ZOOMS.length - 1}
                onClick={() => setZoomIndex((value) => Math.min(ZOOMS.length - 1, value + 1))}
              >
                <ZoomInIcon />
              </Button>
            </Hint>
          </div>
          <HelpText>
            Zoom and scroll move every picture together, so you see the same part.
          </HelpText>
          <div
            className={cn(
              "grid min-h-0 flex-1 gap-2",
              props.items.length === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2",
              props.items.length > 2 && "grid-rows-2 lg:grid-cols-4 lg:grid-rows-1",
            )}
          >
            {props.items.map((item, index) => (
              <figure key={item.id} className="flex min-h-0 min-w-0 flex-col gap-1">
                <div
                  ref={(node) => {
                    panes.current[index] = node;
                  }}
                  onScroll={() => sync(index)}
                  className="min-h-0 flex-1 overflow-auto rounded-lg bg-muted"
                >
                  <img
                    src={props.imageUrl(item) ?? ""}
                    alt={`${item.modelLabel}, seed ${String(item.seed)}`}
                    style={{ width: `${String(zoom * 100)}%` }}
                    className="block h-auto max-w-none"
                  />
                </div>
                <figcaption className="truncate text-xs tabular-nums">
                  <span className="font-medium">{item.modelLabel}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · Seed {item.seed}
                    {item.seconds !== null ? ` · ${formatSeconds(item.seconds)}` : ""}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
