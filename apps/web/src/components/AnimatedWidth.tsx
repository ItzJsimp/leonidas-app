import { type ReactNode, useLayoutEffect, useRef } from "react";

import { fadeOnResize } from "~/lib/fadeOnResize";
import { cn } from "~/lib/utils";

const FADE_MIN_WIDTH_CHANGE = 1;

export function AnimatedWidth({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const contentRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element) return;
    return fadeOnResize(element, "width", FADE_MIN_WIDTH_CHANGE);
  }, []);

  return (
    <span data-slot="animated-width" className={cn("inline-block overflow-hidden", className)}>
      <span ref={contentRef} className="block w-max whitespace-nowrap">
        {children}
      </span>
    </span>
  );
}
