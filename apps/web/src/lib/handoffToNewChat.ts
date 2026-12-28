import {
  scopedProjectKey,
  scopedThreadKey,
  scopeProjectRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type {
  MessageId,
  OrchestrationV2Run,
  OrchestrationV2ThreadProjection,
  RunId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { formatThreadLink, listThreadLinks } from "@t3tools/shared/threadLinks";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { type DraftId, useComposerDraftStore } from "../composerDraftStore";
import {
  deriveLogicalProjectKeyFromSettings,
  type ProjectGroupingSettings,
} from "../logicalProject";
import { readProject } from "../state/entities";
import { newDraftId, newThreadId } from "./utils";

const PENDING_MAX_AGE_MS = 24 * 60 * 60_000;

/** The last plain, `text` or Markdown code block of the reply. Code and answer blocks do not count. */
export function extractResumePrompt(reply: string): string | null {
  let prompt: string | null = null;
  for (const [, , language, body] of reply.matchAll(
    /^(`{3,}|~{3,})([^\n`]*)\n([\s\S]*?)\n\1[ \t]*$/gm,
  )) {
    if (/^(text|txt|md|markdown)?$/.test(language!.trim()) && body!.trim() !== "") {
      prompt = body!.trim();
    }
  }
  return prompt;
}

const UNFINISHED: ReadonlySet<OrchestrationV2Run["status"]> = new Set([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
]);

/** The server refuses an in-chat handoff while any run is in one of these states. */
export const hasUnfinishedRun = (runs: ReadonlyArray<Pick<OrchestrationV2Run, "status">>) =>
  runs.some((run) => UNFINISHED.has(run.status));

export type HandoffRunResult =
  | { readonly status: "working" | "failed" | "removed" }
  | { readonly status: "ready"; readonly prompt: string };

/** What the handoff turn has produced so far. */
export function readHandoffRun(
  projection: Pick<OrchestrationV2ThreadProjection, "runs" | "turnItems">,
  messageId: MessageId,
): HandoffRunResult {
  const first = projection.runs.findLast((candidate) => candidate.userMessageId === messageId);
  if (first === undefined) return { status: "working" };
  let run: OrchestrationV2Run = first;
  if (run.status === "cancelled" && run.startedAt === null) {
    // Taken off the queue, unless "send now" moved the command into the running reply.
    const moved = projection.turnItems.find(
      (item) =>
        item.type === "user_message" && item.messageId === messageId && item.runId !== first.id,
    );
    const target = projection.runs.find((candidate) => candidate.id === moved?.runId);
    if (target === undefined) return { status: "removed" };
    run = target;
  }
  // A server restart stops the run and resumes the same work in a new one.
  const runIds = new Set([run.id]);
  for (;;) {
    const stoppedId: RunId = run.id;
    const resumed = projection.runs.find((item) => item.restartContinuationOfRunId === stoppedId);
    if (resumed === undefined || runIds.has(resumed.id)) break;
    runIds.add(resumed.id);
    run = resumed;
  }
  // "waiting" means only background work is left, so a finished prompt counts already.
  if (run.status === "completed" || run.status === "waiting") {
    const replies = projection.turnItems
      .flatMap((item) =>
        item.type === "assistant_message" &&
        item.runId !== null &&
        runIds.has(item.runId) &&
        !item.streaming
          ? [item]
          : [],
      )
      .toSorted((left, right) => right.ordinal - left.ordinal);
    for (const reply of replies) {
      const prompt = extractResumePrompt(reply.text);
      if (prompt !== null) return { status: "ready", prompt };
    }
    // A reply with no prompt is often a question or an error. It must not become the new chat.
    return { status: run.status === "waiting" ? "working" : "failed" };
  }
  return {
    status: ["failed", "interrupted", "cancelled", "rolled_back"].includes(run.status)
      ? "failed"
      : "working",
  };
}

const CONTINUED_FROM = "Continued from ";

export function buildNewChatPrompt(
  source: { readonly id: string; readonly title: string },
  prompt: string,
): string {
  // The link comes last: the first line names the chat in the sidebar.
  return `${prompt}\n\n${CONTINUED_FROM}${formatThreadLink(source.id, source.title)}.`;
}

/** The chat a handoff prompt came from, read from its "Continued from" line. */
export function continuedFromThreadId(firstMessage: string): ThreadId | null {
  const line = firstMessage.split("\n").findLast((text) => text.startsWith(`${CONTINUED_FROM}[`));
  return line === undefined ? null : (listThreadLinks(line)[0] ?? null);
}

export interface PendingHandoff {
  readonly threadRef: ScopedThreadRef;
  readonly messageId: MessageId;
  readonly startedAt: number;
  /** A handoff that stays in this chat and waits for the current work to finish. */
  readonly inPlace?: boolean;
}

/** Handoffs that wait for the agent. Saved, so a reload does not lose the new chat. */
export const usePendingHandoffStore = create<{
  readonly pending: Readonly<Record<string, PendingHandoff>>;
  readonly start: (threadRef: ScopedThreadRef, messageId: MessageId, inPlace?: boolean) => void;
  readonly remove: (threadRef: ScopedThreadRef) => void;
}>()(
  persist(
    (set) => ({
      pending: {},
      start: (threadRef, messageId, inPlace) =>
        set(({ pending }) => ({
          pending: {
            // A deleted chat or a server that never comes back must not stay here for good.
            ...Object.fromEntries(
              Object.entries(pending).filter(
                ([, entry]) => Date.now() - entry.startedAt < PENDING_MAX_AGE_MS,
              ),
            ),
            [scopedThreadKey(threadRef)]: {
              threadRef,
              messageId,
              startedAt: Date.now(),
              ...(inPlace ? { inPlace } : {}),
            },
          },
        })),
      remove: (threadRef) =>
        set(({ pending }) => {
          const { [scopedThreadKey(threadRef)]: _removed, ...rest } = pending;
          return { pending: rest };
        }),
    }),
    { name: "leonidas-pending-handoffs", partialize: ({ pending }) => ({ pending }) },
  ),
);

/**
 * Makes the new chat as an unsent draft: same project, folder, branch, model and modes as the old
 * chat. The draft stays out of the project's "New chat" slot, so it never replaces another draft.
 */
export function createHandoffDraft(
  source: Pick<
    EnvironmentThreadShell,
    | "environmentId"
    | "id"
    | "projectId"
    | "title"
    | "branch"
    | "worktreePath"
    | "runtimeMode"
    | "interactionMode"
    | "modelSelection"
  >,
  prompt: string,
  groupingSettings: ProjectGroupingSettings,
): DraftId {
  const draftId = newDraftId();
  const projectRef = scopeProjectRef(source.environmentId, source.projectId);
  const project = readProject(projectRef);
  useComposerDraftStore.setState((state) => ({
    draftThreadsByThreadKey: {
      ...state.draftThreadsByThreadKey,
      [draftId]: {
        threadId: newThreadId(),
        environmentId: source.environmentId,
        projectId: source.projectId,
        logicalProjectKey: project
          ? deriveLogicalProjectKeyFromSettings(project, groupingSettings)
          : scopedProjectKey(projectRef),
        createdAt: new Date().toISOString(),
        runtimeMode: source.runtimeMode,
        interactionMode: source.interactionMode,
        branch: source.branch,
        worktreePath: source.worktreePath,
        envMode: source.worktreePath ? "worktree" : "local",
        startFromOrigin: false,
        promotedTo: null,
      },
    },
  }));
  const drafts = useComposerDraftStore.getState();
  drafts.setPrompt(draftId, buildNewChatPrompt(source, prompt));
  drafts.setModelSelection(draftId, source.modelSelection, { replaceOptions: true });
  return draftId;
}
