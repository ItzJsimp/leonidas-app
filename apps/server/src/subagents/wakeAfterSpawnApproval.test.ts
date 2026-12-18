import { describe, expect, it } from "@effect/vitest";
import {
  type OrchestrationV2Command,
  SubagentSpawnApprovalError,
  type SubagentSpawnApproval,
  ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import {
  spawnApprovalWakeCommand,
  wakeThreadAfterLateSpawnApproval,
} from "./wakeAfterSpawnApproval.ts";

const approval: SubagentSpawnApproval = {
  id: "spawn:thread-1:req-1",
  threadId: ThreadId.make("thread-1"),
  threadTitle: "Main chat",
  subagent: "delegated task",
  model: "claude-opus-5-5",
  account: "Claude (Work)",
  reason: "Review dictation changes",
  filesInScope: [],
  toolCount: 0,
  estimatedStartTokens: 1_200,
  tierSource: "app",
  goodFor: "hard judgment",
  requestedAt: "2026-12-18T01:28:23.000Z",
};

describe("wakeThreadAfterLateSpawnApproval", () => {
  it.effect("dispatches a queue_after_active subagent notification wake for allow_once", () =>
    Effect.gen(function* () {
      const dispatched: Array<OrchestrationV2Command> = [];
      yield* wakeThreadAfterLateSpawnApproval({
        threadManagement: {
          getThreadShell: () => Effect.succeed({ archivedAt: null }),
          dispatch: (command) =>
            Effect.sync(() => {
              dispatched.push(command);
            }),
        },
        approval,
        decision: { kind: "allow_once" },
      });

      expect(dispatched).toHaveLength(1);
      expect(dispatched[0]).toMatchObject({
        type: "message.dispatch",
        threadId: approval.threadId,
        dispatchMode: { type: "queue_after_active" },
        createdBy: "agent",
        creationSource: "server",
        notification: {
          source: { kind: "subagent" },
          outcome: "updated",
          summary: "Approved delegated task on claude-opus-5-5",
        },
      });
      if (dispatched[0]?.type === "message.dispatch") {
        expect(dispatched[0].text).toContain("Retry leo_delegate_task now");
        expect(dispatched[0].text).toContain("Claude (Work)");
      }
    }),
  );

  it("formats allow_thread, deny, and redirect wake messages clearly", () => {
    const allowThread = spawnApprovalWakeCommand(approval, { kind: "allow_thread" });
    expect(allowThread.notification?.summary).toContain("for this chat");
    expect(allowThread.notification?.outcome).toBe("updated");

    const deny = spawnApprovalWakeCommand(approval, { kind: "deny" });
    expect(deny.notification?.outcome).toBe("cancelled");
    expect(deny.text).toContain("Do not retry it");

    const redirect = spawnApprovalWakeCommand(approval, {
      kind: "redirect",
      text: "Use Haiku instead",
    });
    expect(redirect.notification?.summary).toContain("Redirected");
    expect(redirect.text).toContain("Use Haiku instead");
  });

  it.effect("skips waking missing or archived threads", () =>
    Effect.gen(function* () {
      const dispatched: Array<OrchestrationV2Command> = [];
      for (const shell of [null, { archivedAt: "2026-12-18T00:00:00.000Z" }]) {
        yield* wakeThreadAfterLateSpawnApproval({
          threadManagement: {
            getThreadShell: () => Effect.succeed(shell),
            dispatch: (command) =>
              Effect.sync(() => {
                dispatched.push(command);
              }),
          },
          approval,
          decision: { kind: "allow_once" },
        });
      }
      expect(dispatched).toEqual([]);
    }),
  );

  it.effect("does not fail the user click if waking the parent thread errors", () =>
    Effect.gen(function* () {
      yield* wakeThreadAfterLateSpawnApproval({
        threadManagement: {
          getThreadShell: () => Effect.succeed({ archivedAt: null }),
          dispatch: () =>
            Effect.fail(new SubagentSpawnApprovalError({ message: "provider offline" })),
        },
        approval,
        decision: { kind: "allow_once" },
      });
    }),
  );
});
