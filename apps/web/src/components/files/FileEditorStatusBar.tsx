import type { EnvironmentId } from "@t3tools/contracts";
import { CheckIcon, SearchIcon, TriangleAlertIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";

import { useProjectFileSaveStatus } from "./projectFilesQueryState";

/** The strip under an open file: its save state, and the tap path to find and replace. */
export function FileEditorStatusBar(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string;
  readonly onSave: () => void;
  readonly onFind?: () => void;
}) {
  const status = useProjectFileSaveStatus(props.environmentId, props.cwd, props.relativePath);
  return (
    <div
      data-file-save-status={status}
      className="flex h-8 shrink-0 items-center gap-2 border-t border-border/60 bg-background px-3 text-xs text-muted-foreground pointer-coarse:h-11"
    >
      {status === "failed" ? (
        <>
          <span role="alert" className="flex items-center gap-1.5 text-destructive">
            <TriangleAlertIcon aria-hidden className="size-3.5" />
            Save failed
          </span>
          <Button size="xs" variant="outline" onClick={props.onSave}>
            Retry
          </Button>
        </>
      ) : (
        <span className="flex items-center gap-1.5">
          {status === "saving" ? (
            <Spinner aria-hidden className="size-3.5" />
          ) : status === "saved" ? (
            <CheckIcon aria-hidden className="size-3.5" />
          ) : (
            <TriangleAlertIcon aria-hidden className="size-3.5" />
          )}
          {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : "Not saved"}
        </span>
      )}
      {props.onFind ? (
        <Button size="xs" variant="ghost" className="ml-auto" onClick={props.onFind}>
          <SearchIcon />
          Find and replace
        </Button>
      ) : null}
    </div>
  );
}
