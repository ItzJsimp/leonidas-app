import { countChanges, lineDiff, type DiffLine } from "@t3tools/shared/lineDiff";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

const TOUCH = "max-sm:min-h-11";

const LINE_STYLE = {
  same: "text-muted-foreground",
  add: "bg-chart-good/15",
  del: "bg-error/15",
} as const;
const LINE_MARK = { same: "  ", add: "+ ", del: "- " } as const;

/** The changed lines with two lines of context around each, so a long file shows only what moved. */
function withContext(lines: ReadonlyArray<DiffLine>): ReadonlyArray<DiffLine> {
  const near = new Set<number>();
  lines.forEach((line, index) => {
    if (line.kind === "same") return;
    for (let at = Math.max(0, index - 2); at <= Math.min(lines.length - 1, index + 2); at++)
      near.add(at);
  });
  return lines.filter((_, index) => near.has(index));
}

/**
 * Tells the user that core has a version of this skill, and shows what changed from their copy.
 * "Take new" saves their copy first. "Keep mine" hides this until core changes again.
 */
export function SkillUpdateBanner(props: {
  readonly kind: "update" | "differs";
  readonly mine: string;
  readonly core: string;
  readonly busy: boolean;
  readonly onTakeNew: () => void;
  readonly onKeepMine: () => void;
}) {
  const lines = lineDiff(props.mine, props.core);
  const counts = lines ? countChanges(lines) : null;
  const changed = lines && withContext(lines);
  const isUpdate = props.kind === "update";

  return (
    <section
      aria-label="Skill update"
      className="mt-4 rounded-xl border border-update/40 bg-update-surface p-4"
    >
      <h2 className="text-sm font-semibold text-update-foreground">
        {isUpdate ? "Update available" : "Differs from the core version"}
      </h2>
      <p className="mt-1 text-sm">
        {isUpdate
          ? "A new version came with Leonidas. You changed your copy, so it stays as it is until you choose."
          : "Your copy of this skill is not the one Leonidas ships. It stays as it is until you choose."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" className={TOUCH} disabled={props.busy} onClick={props.onTakeNew}>
          Take new
        </Button>
        <Button
          size="sm"
          variant="outline"
          className={TOUCH}
          disabled={props.busy}
          onClick={props.onKeepMine}
        >
          Keep mine
        </Button>
        <span className="text-xs text-muted-foreground">Take new saves your copy first.</span>
      </div>
      <h3 className="mt-4 mb-2 flex items-baseline justify-between text-sm font-semibold">
        What changed
        {counts ? (
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            +{counts.added} −{counts.removed}
          </span>
        ) : null}
      </h3>
      {changed === null ? (
        <p className="text-sm text-muted-foreground">
          The files are too long to compare here. Take new to see the core version.
        </p>
      ) : changed.length === 0 ? (
        <p className="text-sm text-muted-foreground">The text is the same.</p>
      ) : (
        <pre
          aria-label="Changes from your copy to the new version"
          className="overflow-x-auto rounded-lg border border-border bg-code font-mono text-xs leading-6"
        >
          {changed.map((line, index) => (
            <span
              key={index}
              className={cn("block px-3 whitespace-pre-wrap", LINE_STYLE[line.kind])}
            >
              {LINE_MARK[line.kind]}
              {line.text}
            </span>
          ))}
        </pre>
      )}
    </section>
  );
}
