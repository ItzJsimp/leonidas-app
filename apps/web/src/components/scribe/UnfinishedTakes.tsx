import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ScribeFailedTake } from "@t3tools/contracts";
import { formatDuration } from "@t3tools/shared/orchestrationTiming";
import { useAtomValue } from "@effect/atom-react";
import { Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";

import { requestConfirmDialog } from "~/confirmDialog";
import { useEnvironmentQuery } from "~/state/query";
import { scribeDeleteFailed, scribeFailedQuery, scribeRetry } from "~/state/scribe";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { commandErrorMessage, relativeTimeLabel } from "./home.logic";
import { IconButton } from "./ScribeParts";
import type { ScribeTabProps } from "./ScribePage";

/** Dictations that have audio but no text yet: the vendor, the network or the computer stopped. */
export function UnfinishedTakes({ environmentId, live }: ScribeTabProps) {
  const query = useEnvironmentQuery(scribeFailedQuery({ environmentId, input: {} }));
  const runRetry = useAtomCommand(scribeRetry, { reportFailure: false });
  const runDelete = useAtomCommand(scribeDeleteFailed, { reportFailure: false });
  const allowed = useAtomValue(scribeRetry.permissionAtom(environmentId));
  const [chosen, setChosen] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const { refresh } = query;
  const ready =
    live.connected === true && live.state !== "listening" && live.state !== "processing";
  // The engine settles a take before it is ready again, so this read has the result of each one.
  // An error while ready is a cut-off take that the engine found after a restart.
  const settled = ready ? (live.lastError?.at ?? "") : null;
  useEffect(() => {
    if (settled !== null) refresh();
  }, [settled, refresh]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const items = query.data?.items ?? [];
  if (items.length === 0 || live.connected === false) return null;

  const retry = async (take: ScribeFailedTake) => {
    setError(null);
    setChosen(take.id);
    setSending(true);
    const result = await runRetry({ environmentId, input: { id: take.id } });
    setSending(false);
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    setError(commandErrorMessage(squashAtomCommandFailure(result)));
    refresh();
  };
  const discard = async (take: ScribeFailedTake) => {
    const confirmed = await requestConfirmDialog(
      "Delete this recording?\nIt has no text yet, so its words are lost.",
      { variant: "destructive" },
    );
    if (!confirmed) return;
    setError(null);
    const result = await runDelete({ environmentId, input: { id: take.id } });
    if (result._tag !== "Success" && !isAtomCommandInterrupted(result)) {
      setError(commandErrorMessage(squashAtomCommandFailure(result)));
    }
    refresh();
  };

  return (
    <section aria-label="Unfinished dictations" className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {items.map((take) => (
          <li key={take.id} className="flex items-center gap-3 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Not transcribed yet</p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {[
                  relativeTimeLabel(take.at, now),
                  formatDuration(take.durationMs),
                  ...(take.private ? ["Private"] : []),
                ].join(" · ")}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!ready || !allowed || sending}
              onClick={() => void retry(take)}
            >
              {chosen === take.id && (sending || live.state === "processing")
                ? "Retrying…"
                : "Retry"}
            </Button>
            <IconButton
              label="Delete recording"
              disabled={!ready || !allowed || sending}
              onClick={() => void discard(take)}
            >
              <Trash2Icon aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </section>
  );
}
