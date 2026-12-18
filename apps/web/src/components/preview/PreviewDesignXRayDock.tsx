import type { PreviewDesignXRayReport, PreviewViewportSetting } from "@t3tools/contracts";
import { LoaderCircle } from "lucide-react";
import type { CSSProperties } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import {
  driftCountLabel,
  fixAllDriftLabel,
  isMirrorWidthActive,
  mirrorThumbWidth,
  XRAY_KIND_CHIP_CLASS,
  XRAY_KIND_LABEL,
  XRAY_MIRROR_WIDTHS,
} from "./previewDesignXRay.logic";

interface Props {
  report: PreviewDesignXRayReport | null;
  scanning: boolean;
  viewport: PreviewViewportSetting;
  onSelectWidth: (mirror: (typeof XRAY_MIRROR_WIDTHS)[number]) => void;
  onRescan: () => void;
  onFixAll: () => void;
}

// Small block-shaped preview of the page at one width, drawn with tokens only.
function WidthThumb({ selected, narrow }: { selected: boolean; narrow: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "relative h-28 overflow-hidden rounded-sm border bg-background",
        selected ? "border-state" : "border-input",
      )}
    >
      <div className="flex h-2.5 items-center justify-end gap-0.5 border-b border-border bg-card pr-1">
        <span className="h-1.5 w-2 rounded-xs border border-input" />
        {narrow ? null : <span className="h-1.5 w-2 rounded-xs border border-primary" />}
      </div>
      <div className="mx-1.5 mt-1.5 h-[3px] w-3/5 rounded-full bg-input" />
      <div className="mx-1.5 mt-1.5 h-[3px] w-2/5 rounded-full bg-input" />
    </div>
  );
}

export function PreviewDesignXRayDock({
  report,
  scanning,
  viewport,
  onSelectWidth,
  onRescan,
  onFixAll,
}: Props) {
  const findings = report?.findings ?? [];
  const count = findings.length;
  return (
    <section
      aria-label="3-width mirror"
      data-testid="preview-xray-dock"
      className="flex max-h-[55%] min-h-0 shrink-0 flex-col gap-3 overflow-y-auto border-t border-border bg-background px-3 py-3 sm:px-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-sm font-medium text-foreground">3-width mirror</span>
        <span className="text-xs text-muted-foreground">Selection follows all three</span>
        <span className="flex-1" />
        <span
          className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums"
          aria-live="polite"
        >
          {scanning ? <LoaderCircle className="size-3 animate-spin" aria-hidden /> : null}
          {driftCountLabel(count)}
        </span>
        <Button
          variant="outline"
          size="compact"
          type="button"
          className="h-11 sm:h-7"
          onClick={onRescan}
          disabled={scanning}
        >
          Rescan
        </Button>
        <Button
          variant="default"
          type="button"
          className="h-11 sm:h-8"
          onClick={onFixAll}
          disabled={count === 0}
        >
          {fixAllDriftLabel(count)}
        </Button>
      </div>

      <div className="flex items-end gap-3 sm:gap-5" role="group" aria-label="Preview width">
        {XRAY_MIRROR_WIDTHS.map((mirror) => {
          const active = isMirrorWidthActive(viewport, mirror);
          return (
            <button
              key={mirror.width}
              type="button"
              aria-pressed={active}
              aria-label={`Show the page at ${mirror.width} px wide`}
              onClick={() => onSelectWidth(mirror)}
              style={
                {
                  "--xray-grow": mirror.width,
                  "--xray-w": `${mirrorThumbWidth(mirror.width)}px`,
                } as CSSProperties
              }
              className="min-w-11 flex-[var(--xray-grow)_1_0%] rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:w-[var(--xray-w)] sm:flex-none"
            >
              <WidthThumb selected={active} narrow={mirror.width < 500} />
              <div
                className={cn(
                  "mt-1.5 font-mono text-2xs tabular-nums",
                  active ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {mirror.width}
              </div>
            </button>
          );
        })}
      </div>

      {count === 0 ? (
        <p className="text-xs text-muted-foreground">
          {scanning
            ? "Scanning the page…"
            : "No drift found at this width. Switch width to check the others."}
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5" aria-label="Drift findings">
          {findings.map((finding) => (
            <li key={finding.id} className="flex items-start gap-2 text-xs">
              <span
                className={cn(
                  "inline-flex h-5 w-16 shrink-0 items-center justify-center rounded-md text-2xs font-medium",
                  XRAY_KIND_CHIP_CLASS[finding.kind],
                )}
                data-xray-kind={finding.kind}
              >
                {XRAY_KIND_LABEL[finding.kind]}
              </span>
              <span className="min-w-0 text-muted-foreground">{finding.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
