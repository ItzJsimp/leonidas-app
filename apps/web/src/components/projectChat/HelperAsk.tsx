import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import type { MouseEvent } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { useThreadProjection } from "~/state/entities";

import { usePeek } from "../windows/inbox/ApprovalQueuePeek";
import type { HelperAsk as Ask } from "./useProjectChat";

const NOTHING = () => {};
const TOUCH = "max-sm:min-h-11 pointer-coarse:min-h-11";

/** A double click must not also answer the next request, which can take the same place. */
const once = (run: () => void) => (event: MouseEvent) => {
  if (event.detail < 2) run();
};

/**
 * The helper's real open request, answered from the Project chat. Only a click here sends the
 * answer, and it goes to the helper's own chat. No agent tool can answer an approval.
 */
export function HelperAsk(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly ask: Ask;
  readonly className?: string;
}) {
  const { environmentId, threadId, title, ask } = props;
  const peek = usePeek(
    {
      id: `thread:${threadId}:${ask}`,
      kind: ask,
      source: "thread",
      title: ask === "approval" ? "Approval needed" : "Question for you",
      threadId,
      environmentId,
      threadTitle: title,
      at: 0,
    },
    environmentId,
    NOTHING,
  );
  const loading = useThreadProjection(scopeThreadRef(environmentId, threadId)) === null;
  if (peek === null) return null;
  const { question } = peek;
  return (
    <section
      aria-label={`${title}: ${peek.title}`}
      aria-busy={loading || peek.busy}
      className={cn("rounded-lg border border-input bg-card p-3", props.className)}
    >
      <h4 className="text-xs font-medium">{peek.title}</h4>
      {loading ? (
        <div className="mt-2 h-9 animate-skeleton rounded-md bg-input" />
      ) : question ? (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{question.text}</p>
      ) : peek.detail ? (
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-code px-2.5 py-2 font-mono text-xs leading-5 text-code-foreground">
          {peek.detail}
        </pre>
      ) : null}
      {question ? (
        <div role="group" aria-label="Answers" className="mt-2 flex flex-col gap-1.5">
          {question.options.map((option) => (
            <Button
              key={option.value}
              size="sm-multiline"
              variant={peek.choice === option.value ? "secondary" : "outline"}
              aria-pressed={peek.choice === option.value}
              className={cn("justify-start text-left", TOUCH)}
              onClick={() => peek.setChoice(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="mt-2.5 flex items-center gap-2">
        <Button
          size="sm"
          variant="ghost-muted"
          className={cn("-ml-2 mr-auto", TOUCH)}
          onClick={peek.openChat}
        >
          Open chat
        </Button>
        {ask === "approval" && (loading || peek.decidable) ? (
          <>
            <Button
              size="sm"
              variant="outline"
              className={TOUCH}
              disabled={loading || peek.busy}
              onClick={once(peek.deny)}
            >
              Deny
            </Button>
            <Button
              size="sm"
              className={TOUCH}
              disabled={loading || peek.busy}
              onClick={once(peek.approve)}
            >
              Approve
            </Button>
          </>
        ) : question ? (
          <Button
            size="sm"
            className={TOUCH}
            disabled={peek.busy || peek.choice === null}
            onClick={once(peek.sendAnswer)}
          >
            Send answer
          </Button>
        ) : null}
      </div>
    </section>
  );
}
