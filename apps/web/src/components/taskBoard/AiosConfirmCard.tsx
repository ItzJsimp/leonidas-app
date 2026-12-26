import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { FolderCheckIcon, XIcon } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardAiosConfirm, taskBoardAiosDetectQuery } from "~/state/taskBoard";
import { useAtomCommand } from "~/state/use-atom-command";
import { failureText } from "./useTaskActions.logic";

const dismissKey = (environmentId: EnvironmentId | null) =>
  `leonidas-tasks:aios-banner-dismissed:${environmentId ?? "none"}`;

function readDismissed(environmentId: EnvironmentId | null): boolean {
  try {
    return window.localStorage.getItem(dismissKey(environmentId)) === "1";
  } catch {
    return false;
  }
}

/**
 * One-time confirm banner: until a folder is confirmed, offers the AIOS folders the server found
 * (best match first) or a typed path. Confirming saves it for every client; it then disappears.
 */
export function AiosConfirmCard(props: {
  readonly environmentId: EnvironmentId | null;
  readonly onConfirmed: () => void;
}) {
  const detect = useEnvironmentQuery(
    props.environmentId
      ? taskBoardAiosDetectQuery({ environmentId: props.environmentId, input: {} })
      : null,
  );
  const runConfirm = useAtomCommand(taskBoardAiosConfirm, { reportFailure: false });
  const canConfirm = useAtomValue(taskBoardAiosConfirm.permissionAtom(props.environmentId));
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(dismissKey(props.environmentId), "1");
    } catch {
      // A blocked store only means the banner returns next visit.
    }
  };

  const { data, refresh } = detect;
  if (!data || data.confirmedRoot !== null || dismissed || readDismissed(props.environmentId))
    return null;

  const confirm = async (root: string) => {
    if (!props.environmentId || busy) return;
    setBusy(true);
    setError(null);
    const result = await runConfirm({ environmentId: props.environmentId, input: { root } });
    setBusy(false);
    if (result._tag === "Success") {
      refresh();
      props.onConfirmed();
    } else if (!isAtomCommandInterrupted(result)) {
      setError(
        failureText(
          squashAtomCommandFailure(result),
          "Could not use that folder. Pick a different folder.",
        ),
      );
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (path.trim()) void confirm(path.trim());
  };

  const best = data.candidates[0];
  const showForm = choosing || !best;
  return (
    <section
      aria-label="Connect your AIOS folder"
      className="flex shrink-0 flex-col border-b border-border bg-muted/30 text-sm"
    >
      <div className="flex min-h-10 items-center gap-2 px-3 py-1 max-sm:flex-wrap">
        <FolderCheckIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate">
          {best ? (
            <>
              Use <span className="font-medium">{best.root}</span> as your AIOS folder?{" "}
              <span className="text-muted-foreground">{best.cardCount} task files</span>
            </>
          ) : (
            "Where is your AIOS folder?"
          )}
        </p>
        {best ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !canConfirm}
            onClick={() => void confirm(best.root)}
          >
            Use this folder
          </Button>
        ) : null}
        {best && !choosing ? (
          <Button size="sm" variant="ghost" onClick={() => setChoosing(true)}>
            Choose another
          </Button>
        ) : null}
        <Button size="icon-sm" variant="ghost" aria-label="Not now" onClick={dismiss}>
          <XIcon />
        </Button>
      </div>
      {showForm ? (
        <form onSubmit={submit} className="flex items-center gap-2 px-3 pb-2">
          <div className="min-w-40 flex-1">
            <Input
              aria-label="AIOS folder path"
              placeholder="Paste the folder that holds your tasks/ folder"
              value={path}
              disabled={busy}
              onChange={(event) => setPath(event.target.value)}
            />
          </div>
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={busy || !canConfirm || !path.trim()}
          >
            Use folder
          </Button>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="px-3 pb-2 text-xs text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </section>
  );
}
