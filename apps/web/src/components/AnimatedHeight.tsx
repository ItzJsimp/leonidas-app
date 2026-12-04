"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { fadeOnResize } from "../lib/fadeOnResize";

/** Smaller changes, such as a line of typed text, do not fade. */
const FADE_MIN_HEIGHT_CHANGE = 16;

export function AnimatedHeight({
  children,
  holdHeight = false,
}: {
  readonly children: ReactNode;
  readonly holdHeight?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Hold keeps the current height while the content swaps underneath.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !holdHeight) return;
    container.style.height = `${Math.ceil(container.getBoundingClientRect().height)}px`;
    container.style.overflow = "clip";
    return () => {
      container.style.height = "";
      container.style.overflow = "";
    };
  }, [holdHeight]);

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content || holdHeight) return;
    return fadeOnResize(content, "height", FADE_MIN_HEIGHT_CHANGE);
  }, [holdHeight]);

  return (
    <div ref={containerRef} data-slot="animated-height" className="[overflow-clip-margin:2px]">
      <div ref={contentRef} style={holdHeight ? { height: "100%" } : undefined}>
        {children}
      </div>
    </div>
  );
}
