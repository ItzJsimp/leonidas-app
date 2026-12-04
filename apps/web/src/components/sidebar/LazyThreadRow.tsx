import { type ReactNode, useEffect, useRef, useState } from "react";

import type { SortableThreadRowBag } from "./LeoSidebarListMarkers";

/** Rows past this index wait until they scroll near the viewport: 1,000 rows took 5.5 s to mount. */
export const EAGER_THREAD_ROWS = 40;

/**
 * Shows a sized placeholder until the row comes within 800 px of the viewport, then mounts the row
 * and keeps it. The placeholder keeps `data-thread-item` and the sortable ref, so drag and drop and
 * shift-select still see every row.
 * shortcut: rows stay mounted after the first view, so scrolling to the end of 1,000 rows mounts
 * all of them. Use a real virtualizer if lists that long become common.
 */
export function LazyThreadRow({
  threadKey,
  eager,
  estimatedHeight,
  sortable,
  children,
}: {
  readonly threadKey: string;
  readonly eager: boolean;
  readonly estimatedHeight: number;
  readonly sortable: SortableThreadRowBag;
  readonly children: () => ReactNode;
}) {
  const [shown, setShown] = useState(eager);
  const ref = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (shown || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown(true);
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [shown]);
  if (shown || eager) return children();
  return (
    <li
      ref={(node) => {
        ref.current = node;
        sortable.setNodeRef(node);
      }}
      data-thread-item={threadKey}
      aria-hidden
      className="list-none"
      style={{ height: estimatedHeight }}
    />
  );
}
