import { describe, expect, it } from "@effect/vitest";
import {
  MessageId,
  NodeId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderThreadId,
  ProviderTurnId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import {
  keepWarmPays,
  keepWarmPingMissed,
  keepWarmReturnOdds,
  keepWarmWindow,
  type KeepWarmRecords,
} from "./KeepWarm.ts";

const NOW_MS = Date.parse("2026-10-19T12:00:00.000Z");
const MINUTE_MS = 60_000;
const at = (offset = 0) => DateTime.makeUnsafe(NOW_MS + offset);
const threadId = ThreadId.make("idle-thread");
const runId = RunId.make("run-1");
const instanceId = ProviderInstanceId.make("claudeAgent");
const providerThreadId = ProviderThreadId.make("provider-thread");
const modelSelection = { instanceId, model: "claude-opus-5-5" };

function records(
  usage: {
    readonly ttlMs?: number | null;
    readonly ageMs?: number;
    readonly keepForMs?: number | null;
  } = {},
): { -readonly [Key in keyof KeepWarmRecords]: KeepWarmRecords[Key] } {
  const messageId = MessageId.make("message-1");
  const nodeId = NodeId.make("root-node");
  return {
    thread: {
      id: threadId,
      projectId: ProjectId.make("project"),
      title: "Idle thread",
      createdBy: "user",
      creationSource: "web",
      providerInstanceId: instanceId,
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      activeProviderThreadId: providerThreadId,
      lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
      forkedFrom: null,
      createdAt: at(-MINUTE_MS),
      updatedAt: at(),
      archivedAt: null,
      settledOverride: null,
      settledAt: null,
      lastVisitedAt: at(),
      deletedAt: null,
      keepWarmUntil: usage.keepForMs === null ? null : at(usage.keepForMs ?? 4 * 60 * MINUTE_MS),
    },
    runs: [
      {
        id: runId,
        threadId,
        ordinal: 1,
        providerInstanceId: instanceId,
        modelSelection,
        providerThreadId,
        userMessageId: messageId,
        rootNodeId: nodeId,
        activeAttemptId: null,
        status: "completed",
        requestedAt: at(-MINUTE_MS),
        startedAt: at(-MINUTE_MS),
        completedAt: at(),
        checkpointId: null,
        contextHandoffId: null,
      },
    ],
    messages: [
      {
        id: messageId,
        threadId,
        runId,
        nodeId,
        role: "user",
        text: "Explain this code",
        attachments: [],
        streaming: false,
        createdBy: "user",
        creationSource: "web",
        createdAt: at(-MINUTE_MS),
        updatedAt: at(-MINUTE_MS),
      },
    ],
    providerThreads: [
      {
        id: providerThreadId,
        driver: ProviderDriverKind.make("claudeAgent"),
        providerInstanceId: instanceId,
        providerSessionId: null,
        appThreadId: threadId,
        ownerNodeId: nodeId,
        nativeThreadRef: null,
        nativeConversationHeadRef: null,
        status: "idle",
        firstRunOrdinal: 1,
        lastRunOrdinal: 1,
        handoffIds: [],
        forkedFrom: null,
        pendingBackgroundTasks: [],
        createdAt: at(-MINUTE_MS),
        updatedAt: at(),
      },
    ],
    providerTurns: [
      {
        id: ProviderTurnId.make("provider-turn-1"),
        providerThreadId,
        nodeId,
        runAttemptId: null,
        nativeTurnRef: null,
        ordinal: 1,
        status: "completed",
        startedAt: at(-MINUTE_MS),
        completedAt: at(),
        tokenUsage: {
          usedTokens: 250_000,
          ...(usage.ttlMs === null ? {} : { promptCacheTtlMs: usage.ttlMs ?? 60 * MINUTE_MS }),
          promptCacheAnchorAt: DateTime.formatIso(at(-(usage.ageMs ?? 10 * MINUTE_MS))),
          updatedAt: DateTime.formatIso(at(-(usage.ageMs ?? 10 * MINUTE_MS))),
        },
      },
    ],
    runtimeRequests: [],
    turnItems: [],
  };
}

describe("keepWarmWindow", () => {
  it("is due 5 minutes before a 1 hour cache expires", () => {
    expect(keepWarmWindow(records({ ageMs: 10 * MINUTE_MS }), NOW_MS)).toEqual({
      runId,
      startMs: NOW_MS + 45 * MINUTE_MS,
      endMs: NOW_MS + 50 * MINUTE_MS,
    });
  });

  it("stops when the switch is off, ended, or the cache already expired", () => {
    expect(keepWarmWindow(records({ keepForMs: null }), NOW_MS)).toBeNull();
    expect(keepWarmWindow(records({ keepForMs: -MINUTE_MS }), NOW_MS)).toBeNull();
    expect(keepWarmWindow(records({ ageMs: 61 * MINUTE_MS }), NOW_MS)).toBeNull();
  });

  it("stops when the next ping would pass the end time", () => {
    expect(
      keepWarmWindow(records({ ageMs: 10 * MINUTE_MS, keepForMs: 30 * MINUTE_MS }), NOW_MS),
    ).toBeNull();
  });

  it("skips a 5 minute cache and an unknown cache length", () => {
    expect(keepWarmWindow(records({ ttlMs: 5 * MINUTE_MS }), NOW_MS)).toBeNull();
    expect(keepWarmWindow(records({ ttlMs: null }), NOW_MS)).toBeNull();
  });
});

describe("keepWarmReturnOdds", () => {
  const gaps = [10, 20, 30, 120].map((minutes) => minutes * MINUTE_MS);

  it("trusts the user's choice with fewer than 3 gaps", () => {
    expect(keepWarmReturnOdds([MINUTE_MS], 0, MINUTE_MS)).toBe(1);
  });

  it("counts the share of longer gaps that end inside the window", () => {
    // Away 15 minutes: 20, 30 and 120 are longer; 20 and 30 end within 20 more minutes.
    expect(keepWarmReturnOdds(gaps, 15 * MINUTE_MS, 20 * MINUTE_MS)).toBeCloseTo(2 / 3);
  });

  it("is low when the user is away longer than any gap seen", () => {
    expect(keepWarmReturnOdds(gaps, 200 * MINUTE_MS, 60 * MINUTE_MS)).toBe(0.1);
  });
});

describe("keepWarmPays", () => {
  const ttlMs = 60 * MINUTE_MS;

  it("pays when a return is likely", () => {
    expect(keepWarmPays({ odds: 1, ttlMs, windowMs: 4 * 60 * MINUTE_MS })).toBe(true);
  });

  it("does not pay when a return is unlikely and many pings remain", () => {
    expect(keepWarmPays({ odds: 0.1, ttlMs, windowMs: 4 * 60 * MINUTE_MS })).toBe(false);
  });

  it("pays for a single ping at modest odds", () => {
    expect(keepWarmPays({ odds: 0.1, ttlMs, windowMs: 30 * MINUTE_MS })).toBe(true);
  });
});

describe("keepWarmWindow history gate", () => {
  it("stops for a user who is away longer than they ever were before", () => {
    const base = records({ ageMs: 10 * MINUTE_MS });
    const first = base.runs[0]!;
    // Four earlier runs, each followed by a 5 minute gap, then 60 idle minutes now.
    base.runs = [1, 2, 3, 4, 5].map((ordinal) => ({
      ...first,
      id: RunId.make(`run-${ordinal}`),
      ordinal,
      userMessageId: MessageId.make(`message-${ordinal}`),
      requestedAt: at((ordinal - 12) * 6 * MINUTE_MS),
      completedAt: at((ordinal - 12) * 6 * MINUTE_MS + MINUTE_MS),
    }));
    expect(keepWarmWindow(base, NOW_MS)).toBeNull();
  });
});

describe("keepWarmPingMissed", () => {
  it("passes a ping that read from cache and fails one that did not", () => {
    expect(keepWarmPingMissed({ inputTokens: 100_000, cachedInputTokens: 99_000 })).toBe(false);
    expect(keepWarmPingMissed({ inputTokens: 100_000, cachedInputTokens: 0 })).toBe(true);
    expect(keepWarmPingMissed({ inputTokens: 100_000 })).toBe(true);
  });
});
