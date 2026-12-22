import type { TaskBoardRequestAnswer } from "@t3tools/contracts";
import { CheckIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { cn } from "~/lib/utils";
import { REQUEST_KIND_ICON } from "./NeedsYouView";
import {
  REQUEST_KIND_LABEL,
  buildAnswer,
  hasFailedClaim,
  parseClaims,
  requestBrief,
} from "./needsYou.logic";
import { relativeTime, type TaskView } from "./taskBoard.logic";
import type { TaskActions } from "./taskBoard.types";

const FIELD_LABEL = {
  approval: "Note",
  question: "Your answer",
  review: "Note",
  manual: "Note",
} as const;

const FIELD_HINT = {
  approval: "Optional for Approve. Needed to Deny.",
  question: "Type the answer the agent needs.",
  review: "Needed to Send back. Needed to Accept when a claim is not done.",
  manual: "Optional.",
} as const;

/** The panel that answers one request. It sits where the task details panel sits. */
export function RequestPanel(props: {
  readonly task: TaskView;
  readonly now: number;
  readonly actions: TaskActions;
  readonly onClose: () => void;
}) {
  const { task, now, actions, onClose } = props;
  const kind = task.request;
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const claims = parseClaims(task.description);
  const brief = requestBrief(task.description);
  const failedClaim = hasFailedClaim(task);
  const busy = sending || actions.isBusy(task.id) || !actions.canEdit;

  if (!kind) return null;
  const Icon = REQUEST_KIND_ICON[kind];

  const send = async (action: TaskBoardRequestAnswer["action"]) => {
    const built = buildAnswer(action, { text, failedClaim });
    if ("blocked" in built) return;
    setSending(true);
    const changed = await actions.answerRequest(task, built.answer);
    setSending(false);
    if (changed) onClose();
  };
  // A button stays off until the server would take its answer, and says why.
  const blockedFor = (action: TaskBoardRequestAnswer["action"]) => {
    const built = buildAnswer(action, { text, failedClaim });
    return "blocked" in built ? built.blocked : null;
  };
  const reason =
    kind === "approval"
      ? blockedFor("deny")
      : kind === "review"
        ? failedClaim
          ? blockedFor("accept")
          : null
        : kind === "question"
          ? blockedFor("answer")
          : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs font-medium">
          <Icon aria-hidden className="size-3.5" />
          {REQUEST_KIND_LABEL[kind]}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {relativeTime(task.updatedAt, now)}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          aria-label="Close request"
          onClick={onClose}
        >
          <XIcon aria-hidden />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <div>
          <h2 className="text-base font-semibold">{task.title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{task.project}</p>
        </div>

        {brief ? (
          <p className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted/40 px-3 py-2 text-sm">
            {brief}
          </p>
        ) : null}

        {kind === "review" && claims.length > 0 ? (
          <section aria-label="Done when">
            <div className="mb-1.5 flex items-baseline justify-between">
              <h3 className="text-xs font-medium uppercase text-muted-foreground">Done when</h3>
              <span className="text-xs text-muted-foreground tabular-nums">
                {claims.filter((claim) => claim.done).length} of {claims.length} pass
              </span>
            </div>
            <ul className="divide-y divide-border rounded-md border border-border">
              {claims.map((claim) => (
                <li key={claim.text} className="flex items-start gap-2 px-3 py-2 text-sm">
                  <span
                    className={cn(
                      "mt-0.5 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-white",
                      claim.done ? "bg-success" : "bg-destructive",
                    )}
                  >
                    {claim.done ? (
                      <CheckIcon aria-hidden className="size-3" />
                    ) : (
                      <XIcon aria-hidden className="size-3" />
                    )}
                    {claim.done ? "Pass" : "Not done"}
                  </span>
                  <span className="min-w-0">{claim.text}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="request-answer" className="text-sm font-medium">
            {FIELD_LABEL[kind]}
          </label>
          <Textarea
            id="request-answer"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={FIELD_HINT[kind]}
            rows={4}
            disabled={busy}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border py-3 pl-4 pr-16">
        {kind === "approval" ? (
          <>
            <Button disabled={busy} onClick={() => void send("approve")}>
              Approve
            </Button>
            <Button
              variant="outline"
              disabled={busy || blockedFor("deny") !== null}
              onClick={() => void send("deny")}
            >
              Deny
            </Button>
          </>
        ) : null}
        {kind === "question" ? (
          <Button
            disabled={busy || blockedFor("answer") !== null}
            onClick={() => void send("answer")}
          >
            Send answer
          </Button>
        ) : null}
        {kind === "review" ? (
          <>
            <Button
              variant={failedClaim ? "default" : "outline"}
              disabled={busy || blockedFor("sendBack") !== null}
              onClick={() => void send("sendBack")}
            >
              Send back
            </Button>
            <Button
              variant={failedClaim ? "outline" : "default"}
              disabled={busy || blockedFor("accept") !== null}
              onClick={() => void send("accept")}
            >
              Accept
            </Button>
          </>
        ) : null}
        {kind === "manual" ? (
          <Button disabled={busy} onClick={() => void send("markDone")}>
            Mark done
          </Button>
        ) : null}
        {/* Always drawn, so the buttons stay put when the hint comes and goes. */}
        <p role="status" className="min-h-4 w-full text-xs text-muted-foreground">
          {reason}
        </p>
      </div>
    </div>
  );
}
