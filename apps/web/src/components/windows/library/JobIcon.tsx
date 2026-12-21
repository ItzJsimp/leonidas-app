import {
  BoxIcon,
  BriefcaseIcon,
  GraduationCapIcon,
  HeartIcon,
  MapIcon,
  PencilLineIcon,
  SparklesIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "~/lib/utils";

const ICONS: Readonly<Record<string, LucideIcon>> = {
  build: WrenchIcon,
  write: PencilLineIcon,
  plan: MapIcon,
  ask: GraduationCapIcon,
  life: HeartIcon,
  business: BriefcaseIcon,
  leonidas: SparklesIcon,
};

/** Tile tints: a token at 15% over the page, with the token's own text color. */
const TINTS: Readonly<Record<string, string>> = {
  build: "bg-primary/15 text-primary",
  write: "bg-series-2/15 text-series-2",
  plan: "bg-state/15 text-state-text",
  ask: "bg-series-1/15 text-series-1",
  life: "bg-destructive/15 text-error-foreground",
  business: "bg-warning/15 text-warning-foreground",
  leonidas: "bg-info/15 text-info",
};

/** A job's icon on a tinted tile. */
export function JobIcon({
  job,
  className,
}: {
  readonly job?: string | undefined;
  readonly className?: string;
}) {
  const Icon = (job !== undefined && Object.hasOwn(ICONS, job) ? ICONS[job] : undefined) ?? BoxIcon;
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg [&>svg]:size-1/2",
        (job !== undefined && Object.hasOwn(TINTS, job) ? TINTS[job] : undefined) ??
          "bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon />
    </span>
  );
}
