import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  derivePendingThreadRequests,
  seedUserInputDraftAnswers,
  type ThreadPendingApproval,
} from "@t3tools/client-runtime/state/thread-requests";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ChevronDownIcon } from "lucide-react";
import { useId, useState, type MouseEvent, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import {
  buildSkippedPendingUserInputDraftAnswer,
  type PendingUserInputDraftAnswer,
  setPendingUserInputInlineCustomAnswer,
  togglePendingUserInputOptionSelection,
} from "~/pendingUserInput";
import { usePendingUserInputDraftStore } from "~/pendingUserInputDraftStore";
import type { PendingUserInput } from "~/session-logic";
import { useThreadProjection } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { ComposerPendingUserInputPanel } from "../chat/ComposerPendingUserInputPanel";
import { MarkdownThreadLink } from "../chat/MarkdownThreadLink";
import {
  ALLOW_TITLE,
  answerText,
  permissionChoices,
  type PermissionChoice,
} from "./helperAsk.logic";

const ANSWER = "max-sm:min-h-11 pointer-coarse:min-h-11";
const NO_DRAFTS: Record<string, PendingUserInputDraftAnswer> = {};

/** Tells the owner what the user chose, once the server took the answer. */
export type OnAnswered = (requestId: string, asked: string, choice: string) => void;

interface HelperProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
  readonly onAnswered?: OnAnswered | undefined;
}

type Sent = { readonly _tag: string } | undefined;

/** Sends one answer at a time. A failed answer opens the choices again, with the reason. */
function useSend() {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (run: () => Promise<Sent>, onSent: () => void) => {
    if (sending) return;
    setSending(true);
    setError(null);
    const result = await run();
    if (result?._tag === "Success") return onSent();
    setSending(false);
    if (result === undefined || isAtomCommandInterrupted(result as never)) return;
    const failure = squashAtomCommandFailure(result as never);
    setError(
      failure instanceof Error && failure.message
        ? failure.message
        : "The answer did not reach the helper. Try again.",
    );
  };
  return { sending, error, clearError: () => setError(null), send };
}

/** The frame of one request: who asks, with a link to its chat, and a way to fold it. */
function AskCard(props: {
  readonly helper: HelperProps;
  readonly needs: string;
  readonly summary: string;
  readonly children: ReactNode;
}) {
  const { environmentId, threadId, title } = props.helper;
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  return (
    <section
      aria-label={`${title}: ${props.needs}`}
      className="min-w-0 overflow-hidden rounded-2xl bg-card"
    >
      <header className="flex min-w-0 items-center gap-2 py-1.5 pr-2 pl-4 text-xs text-muted-foreground max-sm:pl-3">
        <span className="min-w-0 truncate [&_a>span]:hidden max-sm:[&_a]:inline-flex max-sm:[&_a]:min-h-11 max-sm:[&_a]:items-center [&_a:hover]:underline">
          <MarkdownThreadLink environmentId={environmentId} threadId={threadId} label={title} />
        </span>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          className="ml-auto max-sm:size-11 pointer-coarse:size-11"
          aria-label={open ? "Fold this request" : "Show this request"}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
        >
          <ChevronDownIcon className={cn("transition-transform", !open && "-rotate-90")} />
        </Button>
      </header>
      {open ? null : (
        <p className="truncate px-4 pb-2.5 text-sm font-medium max-sm:px-3">{props.summary}</p>
      )}
      <div id={bodyId} hidden={!open}>
        {props.children}
      </div>
    </section>
  );
}

function PermissionAsk({
  helper,
  approval,
}: {
  readonly helper: HelperProps;
  readonly approval: ThreadPendingApproval;
}) {
  const respond = useOrchestrationCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const { sending, error, send } = useSend();
  const [picked, setPicked] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const headingId = useId();
  const { main, more } = permissionChoices(approval);
  const live = approval.responseCapability === "live";
  const asked = ALLOW_TITLE[approval.requestKind];

  const answer = (choice: PermissionChoice) => (event: MouseEvent) => {
    // A double click must not also answer the next request, which can take the same place.
    if (event.detail > 1) return;
    setPicked(choice.decision);
    void send(
      () =>
        respond({
          environmentId: helper.environmentId,
          input: {
            threadId: helper.threadId,
            requestId: approval.requestId,
            decision: choice.decision,
          },
        }),
      () => helper.onAnswered?.(approval.requestId, approval.detail ?? asked, choice.label),
    );
  };

  return (
    <AskCard helper={helper} needs="needs permission" summary={approval.detail ?? asked}>
      <div className="flex flex-col gap-2.5 px-4 pb-3 max-sm:px-3">
        <h4 id={headingId} className="text-sm leading-snug font-medium">
          {asked}
          {approval.appName ? (
            <span className="font-normal text-muted-foreground"> {approval.appName}</span>
          ) : null}
        </h4>
        <pre
          tabIndex={0}
          aria-label="What the helper asks for"
          className="max-h-64 overflow-auto rounded-md bg-code px-2.5 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-code-foreground wrap-anywhere"
        >
          {approval.detail ?? "The AI service gave no details for this request."}
        </pre>
        {live ? (
          <div
            role="group"
            aria-labelledby={headingId}
            className="flex flex-wrap items-start gap-2 pointer-coarse:gap-3"
          >
            {[...main, ...(moreOpen ? more : [])].map((choice) => (
              <span key={choice.decision} className="flex min-w-0 flex-col gap-1">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        size="sm-multiline"
                        variant={choice.decision === "accept" ? "secondary" : "ghost"}
                        className={ANSWER}
                        disabled={sending}
                        aria-busy={sending && picked === choice.decision}
                        onClick={answer(choice)}
                      />
                    }
                  >
                    {choice.label}
                  </TooltipTrigger>
                  <TooltipPopup>{choice.leadsTo}</TooltipPopup>
                </Tooltip>
                {choice.warning ? (
                  <span className="px-2.5 text-xs text-warning-foreground">{choice.warning}</span>
                ) : null}
              </span>
            ))}
            {more.length > 0 && !moreOpen ? (
              <Button
                size="sm-multiline"
                variant="ghost-muted"
                className={ANSWER}
                disabled={sending}
                onClick={() => setMoreOpen(true)}
              >
                More choices
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs">The AI service stopped. Open the helper and start it again.</p>
        )}
        {error ? (
          <p role="alert" className="text-xs text-error-foreground">
            {error}
          </p>
        ) : null}
      </div>
    </AskCard>
  );
}

/** The same question card as the composer, with the same saved draft as the helper's own chat. */
function QuestionAsk({
  helper,
  input,
}: {
  readonly helper: HelperProps;
  readonly input: PendingUserInput;
}) {
  const { environmentId, threadId } = helper;
  const { requestId, questions } = input;
  const respond = useOrchestrationCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const { sending, error, clearError, send } = useSend();
  const key = JSON.stringify([environmentId, threadId, requestId]);
  const stored = usePendingUserInputDraftStore((store) => store.answersByRequestKey[key]);
  const index = usePendingUserInputDraftStore((store) => store.questionIndexByRequestKey[key] ?? 0);
  const note = usePendingUserInputDraftStore((store) => store.additionalContextByRequestKey[key]);
  const setAnswers = usePendingUserInputDraftStore((store) => store.setAnswers);
  const setQuestionIndexes = usePendingUserInputDraftStore((store) => store.setQuestionIndexes);
  const setAdditionalContexts = usePendingUserInputDraftStore(
    (store) => store.setAdditionalContexts,
  );
  const setIndex = (next: number) => setQuestionIndexes((all) => ({ ...all, [key]: next }));

  const edit = (
    questionId: string,
    change: (
      question: PendingUserInput["questions"][number],
      draft: PendingUserInputDraftAnswer | undefined,
    ) => PendingUserInputDraftAnswer,
  ) => {
    const question = questions.find((candidate) => candidate.id === questionId);
    if (question === undefined) return;
    setAnswers((all) => {
      const drafts = seedUserInputDraftAnswers(questions, all[key] ?? NO_DRAFTS);
      return { ...all, [key]: { ...drafts, [questionId]: change(question, drafts[questionId]) } };
    });
  };

  const submit = (answers: Record<string, string | string[]>) => {
    const extra = note?.trim();
    void send(
      () =>
        respond({
          environmentId,
          input: { threadId, requestId, answers, ...(extra ? { additionalContext: extra } : {}) },
        }),
      () =>
        helper.onAnswered?.(
          requestId,
          questions.map((question) => question.question).join(" "),
          answerText(questions, answers),
        ),
    );
  };

  return (
    <AskCard
      helper={helper}
      needs={questions.length > 1 ? `has ${questions.length} questions` : "has a question"}
      summary={questions[index]?.question ?? ""}
    >
      <ComposerPendingUserInputPanel
        embedded
        merged
        pendingUserInputs={[input]}
        respondingRequestIds={sending ? [requestId] : []}
        answers={seedUserInputDraftAnswers(questions, stored ?? NO_DRAFTS)}
        questionIndex={index}
        additionalContext={note ?? ""}
        submitError={error}
        onClearSubmitError={clearError}
        onToggleOption={(id, value) =>
          edit(id, (question, draft) => {
            const next = togglePendingUserInputOptionSelection(question, draft, value);
            // The composer keeps typed text as its own note; here the option replaces it.
            return !question.multiSelect &&
              question.initialAnswer === undefined &&
              (next.selectedOptionValues?.length ?? 0) > 0
              ? { ...next, customAnswer: "" }
              : next;
          })
        }
        onChangeCustomAnswer={(id, value) =>
          edit(id, (question, draft) =>
            question.allowCustomAnswer === false
              ? (draft ?? {})
              : setPendingUserInputInlineCustomAnswer(question, draft, value),
          )
        }
        onChangeAdditionalContext={(value) =>
          setAdditionalContexts((all) => ({ ...all, [key]: value }))
        }
        onSelectQuestionIndex={setIndex}
        onSkipQuestion={(id, value) =>
          edit(id, () =>
            value === null
              ? buildSkippedPendingUserInputDraftAnswer()
              : { selectedOptionValues: [value], customAnswer: "" },
          )
        }
        onSubmit={(answers) => answers && submit(answers)}
        onAdvance={() => setIndex(Math.min(index + 1, questions.length - 1))}
        onDismiss={() => {}}
      />
    </AskCard>
  );
}

/**
 * Every open request of one helper, answered without opening it. Only a click here sends an
 * answer, and it goes to the helper's own chat, so the Project chat's agent is not woken.
 * The cards follow the helper's record: an answer given elsewhere removes them.
 */
export function HelperAsk(props: HelperProps & { readonly className?: string }) {
  const { environmentId, threadId, title } = props;
  const thread = useThreadProjection(scopeThreadRef(environmentId, threadId));
  if (thread === null) {
    return (
      <div
        aria-busy
        aria-label={`Reading what ${title} asks`}
        className={cn("h-24 animate-skeleton rounded-2xl bg-input", props.className)}
      />
    );
  }
  const { approvals, userInputs } = derivePendingThreadRequests(thread.projection);
  if (approvals.length + userInputs.length === 0) return null;
  return (
    <div className={cn("flex min-w-0 flex-col gap-5", props.className)}>
      {approvals.map((approval) => (
        <PermissionAsk key={approval.requestId} helper={props} approval={approval} />
      ))}
      {userInputs.map((input) => (
        <QuestionAsk key={input.requestId} helper={props} input={input} />
      ))}
    </div>
  );
}
