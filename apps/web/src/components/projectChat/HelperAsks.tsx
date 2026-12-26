import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { CheckIcon } from "lucide-react";

import { useChildThreadInputs } from "~/state/entities";

import { MarkdownThreadLink } from "../chat/MarkdownThreadLink";
import { type HelperAnswer, useHelperAnswerStore } from "./helperAnswerStore";
import { HelperAsk } from "./HelperAsk";
import { useIsInOtherPane } from "./helperPane";

function AnsweredLine({
  answer,
  environmentId,
}: {
  readonly answer: HelperAnswer;
  readonly environmentId: ScopedThreadRef["environmentId"];
}) {
  return (
    <p className="flex min-w-0 items-center gap-2 px-4 py-1 text-xs text-muted-foreground max-sm:px-3">
      <CheckIcon aria-hidden className="size-3.5 shrink-0 text-state-text" />
      <span className="min-w-0 truncate font-medium text-foreground [&_a>span]:hidden [&_a:hover]:underline">
        <MarkdownThreadLink
          environmentId={environmentId}
          threadId={answer.threadId as ScopedThreadRef["threadId"]}
          label={answer.helper}
        />
      </span>
      <span className="min-w-0 truncate text-foreground">{answer.choice}</span>
      <span className="min-w-0 truncate">{answer.asked}</span>
    </p>
  );
}

/** At the end of the Project chat: each helper that waits on the user, and what was just answered. */
export function HelperAsks({
  threadRef,
  turn,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly turn: string;
}) {
  const { environmentId } = threadRef;
  const isInOtherPane = useIsInOtherPane();
  // A helper that is open beside this chat shows its own request.
  const asking = useChildThreadInputs(threadRef).filter(
    (helper) => !isInOtherPane(scopeThreadRef(environmentId, helper.id)),
  );
  const answers = useHelperAnswerStore((store) => store.answers);
  const add = useHelperAnswerStore((store) => store.add);
  const answered = answers.filter((answer) => answer.turn === turn);
  if (asking.length + answered.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-5 pt-2 pb-3" data-helper-asks>
      {answered.map((answer) => (
        <AnsweredLine key={answer.requestId} answer={answer} environmentId={environmentId} />
      ))}
      {asking.map((helper) => (
        <div key={helper.id} data-helper-ask={helper.id}>
          <HelperAsk
            environmentId={environmentId}
            threadId={helper.id}
            title={helper.title}
            onAnswered={(requestId, asked, choice) =>
              add({ requestId, threadId: helper.id, helper: helper.title, asked, choice, turn })
            }
          />
        </div>
      ))}
    </div>
  );
}
