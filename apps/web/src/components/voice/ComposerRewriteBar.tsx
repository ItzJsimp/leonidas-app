import type { EnvironmentId } from "@t3tools/contracts";
import { SparklesIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useEnvironmentQuery } from "../../state/query";
import { scribeRewritePresetsQuery, scribeRewriteText } from "../../state/scribe";
import { useAtomCommand } from "../../state/use-atom-command";
import { commandErrorMessage } from "../scribe/home.logic";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { rovingGroup } from "../../lib/rovingGroup";

export interface RewriteSelection {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

interface Props {
  readonly environmentId: EnvironmentId;
  /** The selected text of the composer, or null when nothing is selected. */
  readonly readSelection: () => RewriteSelection | null;
  /** Replaces `expected` at `start`. False when the text changed in the meantime. */
  readonly replace: (start: number, expected: string, next: string) => boolean;
}

const SETTLE_MS = 150;

const sameSelection = (a: RewriteSelection | null, b: RewriteSelection | null) =>
  a === b || (a?.start === b?.start && a?.end === b?.end && a?.text === b?.text);

/**
 * The phone form of the desktop rewrite picker. A browser cannot see the desktop hotkey, so the
 * presets show under the text as soon as some of it is selected.
 */
export function ComposerRewriteBar({ environmentId, readSelection, replace }: Props) {
  const [selection, setSelection] = useState<RewriteSelection | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<{ start: number; before: string; after: string } | null>(null);
  const run = useAtomCommand(scribeRewriteText, { reportFailure: false });
  const read = useRef(readSelection);
  useEffect(() => {
    read.current = readSelection;
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const next = read.current();
      setSelection((now) => (sameSelection(now, next) ? now : next));
      if (next) setUndo(null);
    };
    // The editor records a new selection on this same event, so read it later. The wait also keeps
    // the bar still while a finger drags the selection handles.
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(update, SETTLE_MS);
    };
    document.addEventListener("selectionchange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", schedule);
    };
  }, []);
  const presets =
    useEnvironmentQuery(
      selection || running ? scribeRewritePresetsQuery({ environmentId, input: {} }) : null,
    ).data?.presets ?? [];

  const rewrite = async (preset: string) => {
    if (!selection || running) return;
    const { start, text } = selection;
    setRunning(preset);
    setError("");
    const result = await run({ environmentId, input: { text, preset } });
    setRunning(null);
    if (result._tag !== "Success") {
      if (!isAtomCommandInterrupted(result))
        setError(commandErrorMessage(squashAtomCommandFailure(result)));
      return;
    }
    const after = result.value.text;
    if (replace(start, text, after)) {
      setSelection(null);
      setUndo({ start, before: text, after });
    } else setError("The text changed during the rewrite. Select it and try again.");
  };

  if (!undo && !error && !running && (!selection || presets.length === 0)) return null;
  return (
    <div
      ref={rovingGroup}
      role="toolbar"
      aria-label="Rewrite selected text"
      // A tap here must not end the text selection.
      onMouseDown={(event) => event.preventDefault()}
      className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain px-3 pb-2 pointer-coarse:pt-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {running ? (
        <Spinner className="size-4 shrink-0" />
      ) : (
        <SparklesIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      )}
      {error ? (
        <p role="alert" className="min-w-0 flex-1 text-xs text-error-foreground">
          {error}
        </p>
      ) : null}
      {undo ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            if (!replace(undo.start, undo.after, undo.before))
              setError("The text changed, so the rewrite cannot be undone.");
            setUndo(null);
          }}
        >
          Undo rewrite
        </Button>
      ) : null}
      {error ? (
        <Button type="button" size="sm" variant="ghost" onClick={() => setError("")}>
          Dismiss
        </Button>
      ) : null}
      {selection && !undo
        ? presets.map((preset) => (
            <Button
              key={preset.name}
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              title={preset.description}
              disabled={running !== null}
              onClick={() => void rewrite(preset.name)}
            >
              {preset.name}
            </Button>
          ))
        : null}
    </div>
  );
}
