import { EnvironmentId, MessageId, ProjectId, RunId, ThreadId } from "@t3tools/contracts";
import { ProviderInstanceId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";

vi.mock("../state/entities", () => ({ readProject: () => null }));

import { useComposerDraftStore } from "../composerDraftStore";
import {
  buildNewChatPrompt,
  continuedFromThreadId,
  createHandoffDraft,
  extractResumePrompt,
  hasUnfinishedRun,
  readHandoffRun,
} from "./handoffToNewChat";

const messageId = MessageId.make("message-1");
const runId = RunId.make("run-1");
type Projection = Parameters<typeof readHandoffRun>[0];
const projection = (status: string, replies: ReadonlyArray<string>, streaming = false) =>
  ({
    runs: [{ id: runId, userMessageId: messageId, status }],
    turnItems: replies.map((text, ordinal) => ({
      type: "assistant_message",
      runId,
      ordinal,
      text,
      streaming,
    })),
  }) as unknown as Projection;

it("drops a command taken off the queue, and follows one sent into the running reply", () => {
  const cancelled = { id: runId, userMessageId: messageId, status: "cancelled", startedAt: null };
  const gone = { runs: [cancelled], turnItems: [] } as unknown as Projection;
  expect(readHandoffRun(gone, messageId)).toEqual({ status: "removed" });

  const other = RunId.make("run-2");
  const moved = {
    runs: [cancelled, { id: other, status: "running" }],
    turnItems: [{ type: "user_message", messageId, runId: other }],
  } as unknown as Projection;
  expect(readHandoffRun(moved, messageId)).toEqual({ status: "working" });
});

it("holds an in-chat handoff while any run is unfinished", () => {
  expect(hasUnfinishedRun([{ status: "completed" }, { status: "queued" }])).toBe(true);
  expect(hasUnfinishedRun([{ status: "completed" }, { status: "cancelled" }])).toBe(false);
});

it("takes the last text block and skips answer blocks", () => {
  const reply = [
    "```ts\nconst a = 1;\n```",
    "Resume prompt",
    "```text\nResume from `handoff-docs/a.md`.\nThen step 1.\n```",
    '```leo:choices\n{"q":"Next?"}\n```',
  ].join("\n\n");
  expect(extractResumePrompt(reply)).toBe("Resume from `handoff-docs/a.md`.\nThen step 1.");
  expect(extractResumePrompt("````text\nRun:\n```sh\nls\n```\n````")).toBe("Run:\n```sh\nls\n```");
  expect(extractResumePrompt("No block here.")).toBeNull();
});

it("waits for the turn, then gives the prompt or a failure", () => {
  const done = "```text\nGo on.\n```";
  expect(readHandoffRun({ runs: [], turnItems: [] }, messageId).status).toBe("working");
  expect(readHandoffRun(projection("running", [done]), messageId).status).toBe("working");
  expect(readHandoffRun(projection("waiting", ["Saving."]), messageId).status).toBe("working");
  expect(readHandoffRun(projection("waiting", [done], true), messageId).status).toBe("working");
  expect(readHandoffRun(projection("waiting", [done]), messageId)).toEqual({
    status: "ready",
    prompt: "Go on.",
  });
  // The prompt can come before a short closing message.
  expect(readHandoffRun(projection("completed", [done, "Saved."]), messageId)).toEqual({
    status: "ready",
    prompt: "Go on.",
  });
  expect(readHandoffRun(projection("completed", ["Which file?"]), messageId).status).toBe("failed");
  expect(readHandoffRun(projection("completed", []), messageId).status).toBe("failed");
  expect(readHandoffRun(projection("interrupted", [done]), messageId).status).toBe("failed");
});

it("follows a run that the server resumed after a restart", () => {
  const stopped = projection("interrupted", []);
  const resumed = (status: string, text: string) =>
    ({
      runs: [
        ...stopped.runs,
        { id: "run-2", userMessageId: "resume", status, restartContinuationOfRunId: runId },
      ],
      turnItems: [
        { type: "assistant_message", runId: "run-2", ordinal: 5, text, streaming: false },
      ],
    }) as unknown as Projection;
  expect(readHandoffRun(resumed("running", "Working."), messageId).status).toBe("working");
  expect(readHandoffRun(resumed("completed", "```text\nGo on.\n```"), messageId)).toEqual({
    status: "ready",
    prompt: "Go on.",
  });
});

it("links the new chat to the old one", () => {
  const prompt = buildNewChatPrompt({ id: "thread-1", title: "Fix [the] bug" }, "Go on.");
  expect(continuedFromThreadId(prompt)).toBe("thread-1");
  expect(continuedFromThreadId("See [a chat](t3-thread://v1/thread-1).")).toBeNull();
  expect(continuedFromThreadId("Continued from yesterday")).toBeNull();
});

it("makes an unsent draft with the old chat's folder and model, and keeps other drafts", () => {
  const source = {
    environmentId: EnvironmentId.make("env"),
    id: ThreadId.make("thread-1"),
    projectId: ProjectId.make("project"),
    title: "Old chat",
    branch: "task/a",
    worktreePath: "C:/work/a",
    runtimeMode: "full-access" as const,
    interactionMode: "default" as const,
    modelSelection: {
      instanceId: ProviderInstanceId.make("codex"),
      model: "gpt-5.4",
      options: [{ id: "reasoningEffort", value: "high" }],
    },
  };
  const first = createHandoffDraft(source, "One.", {} as never);
  const second = createHandoffDraft(source, "Two.", {} as never);
  const store = useComposerDraftStore.getState();
  expect(store.getDraftSession(second)).toMatchObject({
    projectId: "project",
    branch: "task/a",
    worktreePath: "C:/work/a",
    envMode: "worktree",
    promotedTo: null,
  });
  expect(store.getComposerDraft(first)?.prompt).toContain("One.");
  const draft = store.getComposerDraft(second);
  expect(draft?.prompt).toBe("Two.\n\nContinued from [Old chat](t3-thread://v1/thread-1).");
  expect(draft?.modelSelectionByProvider[source.modelSelection.instanceId]).toEqual(
    source.modelSelection,
  );
  expect(store.logicalProjectDraftThreadKeyByLogicalProjectKey).toEqual({});
});
