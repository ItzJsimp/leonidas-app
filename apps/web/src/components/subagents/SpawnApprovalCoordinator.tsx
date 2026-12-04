import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  SubagentSpawnApproval,
  SubagentSpawnDecision,
  ThreadId,
} from "@t3tools/contracts";
import { BotIcon } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { useEnvironmentQuery } from "~/state/query";
import { subagentRespondSpawnApproval, subagentSpawnApprovalsLive } from "~/state/subagents";
import { useAtomCommand } from "~/state/use-atom-command";
import { formatLabel, formatStartCost, modelDisplayName } from "./spawnApproval.logic";

const TIER_SOURCE_LABEL: Record<SubagentSpawnApproval["tierSource"], string> = {
  app: "app map",
  aios: "your AIOS map",
  subagent: "set by this helper",
};

/**
 * The confirm cards (ADR-0082) for one chat. They show inline in that chat, so a spawn asked
 * in another chat never covers the screen. The sidebar and the alerts tell you which chat waits.
 */
export function ThreadSpawnApprovals(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  // A server without this stream fails the subscription; `data` then stays null and nothing shows.
  const approvals = useEnvironmentQuery(
    subagentSpawnApprovalsLive({ environmentId: props.environmentId, input: {} }),
  ).data;
  const mine = approvals?.filter((approval) => approval.threadId === props.threadId) ?? [];
  if (mine.length === 0) return null;
  return (
    <div className="mx-auto flex w-full max-w-208 flex-col gap-3 px-4 pb-3">
      {mine.map((approval) => (
        <SpawnApprovalCard
          key={approval.id}
          environmentId={props.environmentId}
          approval={approval}
        />
      ))}
    </div>
  );
}

function SpawnApprovalCard(props: {
  readonly environmentId: EnvironmentId;
  readonly approval: SubagentSpawnApproval;
}) {
  const { approval } = props;
  const respond = useAtomCommand(subagentRespondSpawnApproval, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [redirectText, setRedirectText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const model = modelDisplayName(approval.model);
  const titleId = `spawn-approval-${approval.id}`;

  const answer = async (decision: SubagentSpawnDecision) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await respond({
      environmentId: props.environmentId,
      input: { id: approval.id, decision },
    });
    setBusy(false);
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    const failure = squashAtomCommandFailure(result);
    setError(
      failure instanceof Error && failure.message.length > 0
        ? failure.message
        : "The answer did not reach the server. Try again.",
    );
  };

  const submitRedirect = (event: FormEvent) => {
    event.preventDefault();
    const text = redirectText.trim();
    if (text.length > 0) void answer({ kind: "redirect", text });
  };

  const chips = [
    model,
    approval.effort === undefined ? null : `${formatLabel(approval.effort)} effort`,
    approval.accountUsage === undefined
      ? approval.account
      : `${approval.account} · ${approval.accountUsage}`,
    // roughCost already reads "about $0.03" or "under $0.01".
    approval.roughCost === undefined
      ? null
      : approval.roughCost.charAt(0).toUpperCase() + approval.roughCost.slice(1),
  ].filter((chip): chip is string => chip !== null && chip.length > 0);

  return (
    <section
      role="alertdialog"
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl border border-warning/45 bg-card p-4 text-sm text-card-foreground"
    >
      <header className="flex items-start gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning-foreground">
          <BotIcon aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="truncate font-medium">
            Start {approval.subagent} on {model}?
          </h3>
          <p className="text-xs text-muted-foreground">This chat is paused until you answer.</p>
        </div>
      </header>

      <p className="line-clamp-3 break-words">{approval.task ?? approval.reason}</p>

      <ul className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
        {chips.map((chip) => (
          <li key={chip} className="rounded-md bg-secondary px-2 py-0.5">
            {chip}
          </li>
        ))}
      </ul>

      {approval.capWarning === true ? (
        <p role="status" className="rounded-md bg-warning/10 px-2 py-1.5 text-xs">
          You have used 80 percent of today's agent cap. Change it in Settings.
        </p>
      ) : null}

      <details className="text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer select-none hover:text-foreground">
          Details
        </summary>
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
          <dt>Start cost</dt>
          <dd className="tabular-nums">
            {formatStartCost(approval.estimatedStartTokens)} · {approval.toolCount}{" "}
            {approval.toolCount === 1 ? "tool" : "tools"}
          </dd>
          {approval.runtimeMode === undefined ? null : (
            <>
              <dt>Access</dt>
              <dd>{formatLabel(approval.runtimeMode)}</dd>
            </>
          )}
          {approval.workspace === undefined ? null : (
            <>
              <dt>Folder</dt>
              <dd className="break-all font-mono text-2xs">{approval.workspace}</dd>
            </>
          )}
          <dt>Files</dt>
          <dd className="min-w-0">
            {approval.filesInScope.length === 0
              ? "Persona only"
              : `${approval.filesInScope.slice(0, 5).join(", ")}${
                  approval.filesInScope.length > 5
                    ? ` and ${approval.filesInScope.length - 5} more`
                    : ""
                }`}
          </dd>
          <dt>Tier</dt>
          <dd>
            Confirm ({TIER_SOURCE_LABEL[approval.tierSource]}): {approval.goodFor}
          </dd>
        </dl>
        {approval.engineNote === undefined ? null : <p className="mt-2">{approval.engineNote}</p>}
      </details>

      {redirecting ? (
        <form className="flex flex-col gap-2" onSubmit={submitRedirect}>
          <Textarea
            autoFocus
            aria-label="Tell the agent what to do instead"
            placeholder="Tell the agent what to do instead"
            value={redirectText}
            onChange={(event) => setRedirectText(event.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" type="button" onClick={() => setRedirecting(false)}>
              Back
            </Button>
            <Button size="sm" type="submit" disabled={busy || redirectText.trim().length === 0}>
              Send
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy} onClick={() => void answer({ kind: "allow_once" })}>
            Allow once
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void answer({ kind: "allow_thread" })}
          >
            Allow for this chat
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void answer({ kind: "deny" })}
          >
            Deny
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRedirecting(true)}>
            Redirect
          </Button>
        </div>
      )}
      {error === null ? null : (
        <p role="alert" className="text-xs text-destructive-foreground">
          {error}
        </p>
      )}
    </section>
  );
}
