/**
 * Wakes a parent thread when the user answers a spawn approval card after the
 * short-wait `leo_delegate_task` call already returned `approval_pending`.
 *
 * Without this wake, answering the card removes it from the UI and saves the
 * decision in memory while the parent thread stays idle forever.
 *
 * @module wakeAfterSpawnApproval
 */
import {
  CommandId,
  MessageId,
  type OrchestrationV2Command,
  type SubagentSpawnApproval,
  type SubagentSpawnDecision,
  type ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

interface SpawnApprovalThreadWakePort<EGet = never, EDispatch = never> {
  readonly getThreadShell: (
    threadId: ThreadId,
  ) => Effect.Effect<{ readonly archivedAt: unknown } | null, EGet>;
  readonly dispatch: (command: OrchestrationV2Command) => Effect.Effect<unknown, EDispatch>;
}

const approvalWakeCopy = (
  approval: SubagentSpawnApproval,
  decision: SubagentSpawnDecision,
): {
  readonly outcome: "updated" | "cancelled";
  readonly summary: string;
  readonly text: string;
} => {
  const target = `${approval.subagent} on ${approval.model} (${approval.account})`;
  switch (decision.kind) {
    case "allow_once":
      return {
        outcome: "updated",
        summary: `Approved ${approval.subagent} on ${approval.model}`,
        text: `The user approved the pending ${target} spawn. Retry leo_delegate_task now with the same task and clientRequestId so it starts immediately without opening another approval card.`,
      };
    case "allow_thread":
      return {
        outcome: "updated",
        summary: `Approved ${approval.subagent} on ${approval.model} for this chat`,
        text: `The user approved ${target} for this chat. Retry leo_delegate_task now with the same task and clientRequestId so it starts immediately without opening another approval card.`,
      };
    case "deny":
      return {
        outcome: "cancelled",
        summary: `Denied ${approval.subagent} on ${approval.model}`,
        text: `The user denied the pending ${target} spawn. Do not retry it; continue without this subagent or ask the user how to proceed.`,
      };
    case "redirect":
      return {
        outcome: "updated",
        summary: `Redirected ${approval.subagent} on ${approval.model}`,
        text: `The user stopped the pending ${target} spawn and redirected you: ${decision.text}`,
      };
  }
};

export function spawnApprovalWakeCommand(
  approval: SubagentSpawnApproval,
  decision: SubagentSpawnDecision,
): Extract<OrchestrationV2Command, { readonly type: "message.dispatch" }> {
  const key = `${approval.id}:${approval.requestedAt}`;
  const copy = approvalWakeCopy(approval, decision);
  return {
    type: "message.dispatch",
    commandId: CommandId.make(`server:spawn-approval:${key}`),
    threadId: approval.threadId,
    messageId: MessageId.make(`message:spawn-approval:${key}`),
    text: copy.text,
    notification: {
      source: { kind: "subagent" },
      outcome: copy.outcome,
      summary: copy.summary,
    },
    attachments: [],
    dispatchMode: { type: "queue_after_active" },
    createdBy: "agent",
    creationSource: "server",
  };
}

export const wakeThreadAfterLateSpawnApproval = Effect.fn("wakeThreadAfterLateSpawnApproval")(
  function* <EGet, EDispatch>(input: {
    readonly threadManagement: SpawnApprovalThreadWakePort<EGet, EDispatch>;
    readonly approval: SubagentSpawnApproval;
    readonly decision: SubagentSpawnDecision;
  }) {
    const shell = yield* input.threadManagement
      .getThreadShell(input.approval.threadId)
      .pipe(Effect.orElseSucceed(() => null));
    if (shell === null || shell.archivedAt !== null) return;
    yield* input.threadManagement
      .dispatch(spawnApprovalWakeCommand(input.approval, input.decision))
      .pipe(
        Effect.catch((error) =>
          Effect.logWarning("Could not wake parent thread after late spawn approval", {
            threadId: input.approval.threadId,
            approvalId: input.approval.id,
            decision: input.decision.kind,
            error: error instanceof Error ? error.message : String(error),
          }),
        ),
      );
  },
);
