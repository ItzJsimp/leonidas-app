import { MaximizeIcon, PaintbrushIcon, ScanIcon, MessageSquareTextIcon } from "lucide-react";
import type { ComponentType } from "react";

import { cn } from "~/lib/utils";
import { Hint } from "./Hint";

export type EditTool = "brush" | "instruct" | "upscale" | "expand";

type StripTool = {
  readonly id: EditTool;
  readonly label: string;
  readonly Icon: ComponentType<{ className?: string }>;
};

const TOOLS: readonly StripTool[] = [
  { id: "brush", label: "Brush", Icon: PaintbrushIcon },
  { id: "instruct", label: "Instruct", Icon: MessageSquareTextIcon },
  { id: "upscale", label: "Upscale", Icon: MaximizeIcon },
  { id: "expand", label: "Expand", Icon: ScanIcon },
];

/**
 * The Edit tool strip (Doop `oZU7lU2BqM`). A column of 72 px on a wide window, a row on a phone.
 */
export function EditToolStrip({
  tool,
  onSelect,
  brushReason,
}: {
  readonly tool: EditTool;
  readonly onSelect: (tool: EditTool) => void;
  /** Why Brush is off for this picture, or null when it works. */
  readonly brushReason: string | null;
}) {
  return (
    <nav
      aria-label="Edit tools"
      className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 min-[728px]:w-18 min-[728px]:flex-col min-[728px]:items-center min-[728px]:overflow-visible min-[728px]:border-r min-[728px]:border-b-0 min-[728px]:py-3"
    >
      {TOOLS.map(({ id, label, Icon }) => {
        const reason = id === "brush" ? brushReason : null;
        const active = id === tool;
        const button = (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            aria-disabled={reason ? true : undefined}
            onClick={() => {
              if (!reason) onSelect(id);
            }}
            className={cn(
              "flex w-14 shrink-0 flex-col items-center gap-1 rounded-lg py-2 text-2xs font-medium text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none",
              active && "bg-surface-raised text-foreground",
              reason && "cursor-not-allowed opacity-50 hover:text-muted-foreground",
            )}
          >
            <Icon className="size-4.5" />
            {label}
          </button>
        );
        return reason ? (
          <Hint key={id} tip={reason}>
            {button}
          </Hint>
        ) : (
          button
        );
      })}
    </nav>
  );
}
