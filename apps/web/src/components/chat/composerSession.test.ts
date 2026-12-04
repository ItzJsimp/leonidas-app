import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  RuntimeRequestId,
  type ServerProvider,
  ThreadId,
} from "@t3tools/contracts";
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  type ComposerFileAttachment,
  type ComposerImageAttachment,
  type ComposerThreadDraftState,
} from "../../composerDraftStore";
import { NO_PROVIDER_MODEL_SELECTION } from "../../providerInstances";
import { questionAttachmentDraftId } from "../../questionAttachments";
import type { PendingApproval, PendingUserInput } from "../../session-logic";
import {
  type ComposerSessionInput,
  readComposerSendSnapshot,
  resolveSessionQuestionAttachmentTarget,
} from "./composerSession";
import {
  COMPOSER_TYPING_IDLE_MS,
  createComposerTypingGuardController,
} from "./composerTypingGuard";

const ENV_ID = EnvironmentId.make("env-local");
const THREAD_ID = ThreadId.make("thread-1");
const THREAD_REF = scopeThreadRef(ENV_ID, THREAD_ID);
const CODEX_DRIVER = ProviderDriverKind.make("codex");
const CLAUDE_DRIVER = ProviderDriverKind.make("claudeAgent");
const CODEX_INSTANCE = ProviderInstanceId.make("codex");
const CLAUDE_INSTANCE = ProviderInstanceId.make("claudeAgent");

function makeDraft(overrides: Partial<ComposerThreadDraftState> = {}): ComposerThreadDraftState {
  return {
    prompt: "",
    images: [],
    files: [],
    nonPersistedImageIds: [],
    persistedAttachments: [],
    terminalContexts: [],
    previewAnnotations: [],
    reviewComments: [],
    threadContexts: [],
    modelSelectionByProvider: {},
    activeProvider: null,
    runtimeMode: null,
    interactionMode: null,
    ...overrides,
  };
}

function makeProvider(
  driver: ProviderDriverKind,
  instanceId: ProviderInstanceId,
  models: ServerProvider["models"],
  overrides: Partial<ServerProvider> = {},
): ServerProvider {
  return {
    driver,
    instanceId,
    enabled: true,
    installed: true,
    version: "1.0.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-12-01T00:00:00.000Z",
    models,
    slashCommands: [],
    skills: [],
    ...overrides,
  };
}

function makeCodexProvider(): ServerProvider {
  return makeProvider(CODEX_DRIVER, CODEX_INSTANCE, [
    {
      slug: "gpt-5.4",
      name: "GPT-5.4",
      isCustom: false,
      capabilities: {
        optionDescriptors: [
          {
            id: "reasoningEffort",
            label: "Effort",
            type: "select",
            currentValue: "medium",
            options: [
              { id: "medium", label: "Medium", isDefault: true },
              { id: "high", label: "High" },
            ],
          },
        ],
      },
    },
  ]);
}

function makeClaudeProvider(): ServerProvider {
  return makeProvider(CLAUDE_DRIVER, CLAUDE_INSTANCE, [
    {
      slug: "claude-opus-4-6",
      name: "Claude Opus 4.6",
      isCustom: false,
      capabilities: {
        optionDescriptors: [
          {
            id: "effort",
            label: "Effort",
            type: "select",
            currentValue: "high",
            promptInjectedValues: ["ultrathink"],
            options: [
              { id: "high", label: "High", isDefault: true },
              { id: "ultrathink", label: "Ultrathink" },
            ],
          },
        ],
      },
    },
  ]);
}

function makeInput(overrides: Partial<ComposerSessionInput> = {}): ComposerSessionInput {
  return {
    composerDraftTarget: THREAD_REF,
    environmentId: ENV_ID,
    routeKind: "server",
    activeThreadId: THREAD_ID,
    activeRuntimeProviderInstanceId: undefined,
    providerStatuses: [makeCodexProvider()],
    providerCatalogKnown: true,
    settings: DEFAULT_UNIFIED_SETTINGS,
    lockedProvider: null,
    activeThreadModelSelection: null,
    activeProjectDefaultModelSelection: null,
    reportedModelSelection: null,
    requestedInteractionMode: "default",
    runtimeMode: "full-access",
    multipleModelSelections: null,
    onMultipleModelSelectionsChange: () => {},
    pendingApprovals: [],
    pendingUserInputs: [],
    activePendingProgress: null,
    ...overrides,
  };
}

function makeImage(id: string): ComposerImageAttachment {
  return {
    type: "image",
    id,
    name: `${id}.png`,
    mimeType: "image/png",
    sizeBytes: 128,
    previewUrl: `blob:${id}`,
    file: new File(["img"], `${id}.png`, { type: "image/png" }),
  };
}

function makeFile(id: string): ComposerFileAttachment {
  return {
    type: "file",
    id,
    name: `${id}.txt`,
    mimeType: "text/plain",
    sizeBytes: 64,
    file: new File(["txt"], `${id}.txt`, { type: "text/plain" }),
  };
}

function makeApproval(id: string): PendingApproval {
  return {
    requestId: RuntimeRequestId.make(id),
    requestKind: "command",
    createdAt: "2026-12-01T00:00:00.000Z",
    responseCapability: "live",
  };
}

function makePendingUserInput(id: string, questionId: string): PendingUserInput {
  return {
    requestId: RuntimeRequestId.make(id),
    createdAt: "2026-12-01T00:00:00.000Z",
    responseCapability: "live",
    dismissible: true,
    questions: [
      {
        id: questionId,
        header: "Question",
        question: "Pick one",
        multiSelect: false,
        options: [],
      },
    ],
  };
}

describe("readComposerSendSnapshot", () => {
  it("reads live draft content and resolves typed model options and ultrathink effort", () => {
    const threadImage = makeImage("img-thread");
    const threadFile = makeFile("file-thread");
    const draft = makeDraft({
      prompt: "ultrathink: check this module boundary",
      images: [threadImage],
      files: [threadFile],
      activeProvider: CLAUDE_INSTANCE,
      modelSelectionByProvider: {
        [CLAUDE_INSTANCE]: {
          instanceId: CLAUDE_INSTANCE,
          model: "claude-opus-4-6",
          options: [{ id: "effort", value: "high" }],
        },
      },
    });

    const snapshot = readComposerSendSnapshot(
      makeInput({
        providerStatuses: [makeCodexProvider(), makeClaudeProvider()],
      }),
      {
        getComposerDraft: () => draft,
      },
    );

    expect(snapshot.prompt).toBe("ultrathink: check this module boundary");
    expect(snapshot.images).toEqual([threadImage]);
    expect(snapshot.files).toEqual([threadFile]);
    expect(snapshot.providerAvailable).toBe(true);
    expect(snapshot.selectedProvider).toBe(CLAUDE_DRIVER);
    expect(snapshot.selectedModel).toBe("claude-opus-4-6");
    expect(snapshot.selectedPromptEffort).toBe("high");
    expect(snapshot.selectedModelOptionsForDispatch).toEqual([{ id: "effort", value: "high" }]);
    expect(snapshot.selectedModelSelection).toEqual({
      instanceId: CLAUDE_INSTANCE,
      model: "claude-opus-4-6",
      options: [{ id: "effort", value: "high" }],
    });
  });

  it("routes custom answer text and question attachments when answering an unheld pending user input", () => {
    const requestId = RuntimeRequestId.make("req-q1");
    const questionId = "q-1";
    const questionTarget = questionAttachmentDraftId(ENV_ID, THREAD_ID, requestId, questionId);
    const threadImage = makeImage("img-thread");
    const questionImage = makeImage("img-question");
    const questionFile = makeFile("file-question");
    const drafts = new Map<string, ComposerThreadDraftState>([
      [
        "thread",
        makeDraft({
          prompt: "unfinished thread draft",
          images: [threadImage],
        }),
      ],
      [
        questionTarget,
        makeDraft({
          images: [questionImage],
          files: [questionFile],
        }),
      ],
    ]);

    const snapshot = readComposerSendSnapshot(
      makeInput({
        pendingUserInputs: [makePendingUserInput("req-q1", questionId)],
        activePendingProgress: {
          customAnswer: "Use Hybrid Option A",
          activeQuestion: { id: questionId },
        },
      }),
      {
        getComposerDraft: (target) =>
          typeof target === "string"
            ? (drafts.get(target) ?? makeDraft())
            : (drafts.get("thread") ?? makeDraft()),
      },
    );

    expect(snapshot.answeringPendingUserInput).toBe(true);
    expect(snapshot.prompt).toBe("Use Hybrid Option A");
    expect(snapshot.images).toEqual([questionImage]);
    expect(snapshot.files).toEqual([questionFile]);
  });

  it("suppresses held approvals and held user input so the thread draft remains active", () => {
    const approvalShown = makeApproval("appr-1");
    const approvalHeld = makeApproval("appr-2");
    const userInputHeld = makePendingUserInput("req-held", "q-1");
    const threadImage = makeImage("img-thread");
    const questionImage = makeImage("img-question");
    const questionTarget = questionAttachmentDraftId(
      ENV_ID,
      THREAD_ID,
      userInputHeld.requestId,
      "q-1",
    );

    const snapshot = readComposerSendSnapshot(
      makeInput({
        pendingApprovals: [approvalShown, approvalHeld],
        pendingUserInputs: [userInputHeld],
        activePendingProgress: {
          customAnswer: "hidden answer",
          activeQuestion: { id: "q-1" },
        },
      }),
      {
        heldRequestIds: new Set(["appr-2", "req-held"]),
        getComposerDraft: (target) =>
          target === questionTarget
            ? makeDraft({ images: [questionImage] })
            : makeDraft({ prompt: "still typing", images: [threadImage] }),
      },
    );

    expect(snapshot.answeringPendingUserInput).toBe(false);
    expect(snapshot.shownPendingApprovalIds).toEqual([approvalShown.requestId]);
    expect(snapshot.prompt).toBe("still typing");
    expect(snapshot.images).toEqual([threadImage]);
  });

  it("substitutes resolved selection options in draft-route arena lists and drops arena on server routes", () => {
    const draft = makeDraft({
      modelSelectionByProvider: {
        [CODEX_INSTANCE]: {
          instanceId: CODEX_INSTANCE,
          model: "gpt-5.4",
          options: [{ id: "reasoningEffort", value: "high" }],
        },
      },
    });
    const arenaSelections = [
      { instanceId: CODEX_INSTANCE, model: "gpt-5.4" },
      { instanceId: CLAUDE_INSTANCE, model: "claude-opus-4-6" },
    ];

    const draftSnapshot = readComposerSendSnapshot(
      makeInput({
        routeKind: "draft",
        providerStatuses: [makeCodexProvider(), makeClaudeProvider()],
        multipleModelSelections: arenaSelections,
      }),
      { getComposerDraft: () => draft },
    );

    expect(draftSnapshot.multipleModelSelections).toEqual([
      {
        instanceId: CODEX_INSTANCE,
        model: "gpt-5.4",
        options: [{ id: "reasoningEffort", value: "high" }],
      },
      { instanceId: CLAUDE_INSTANCE, model: "claude-opus-4-6" },
    ]);

    const serverSnapshot = readComposerSendSnapshot(
      makeInput({
        routeKind: "server",
        providerStatuses: [makeCodexProvider(), makeClaudeProvider()],
        multipleModelSelections: arenaSelections,
      }),
      { getComposerDraft: () => draft },
    );
    expect(serverSnapshot.multipleModelSelections).toBeNull();
  });

  it("reports providerAvailable false with NO_PROVIDER_MODEL_SELECTION when no provider is configured", () => {
    const snapshot = readComposerSendSnapshot(
      makeInput({
        providerStatuses: [],
        providerCatalogKnown: true,
      }),
      { getComposerDraft: () => makeDraft({ prompt: "hello" }) },
    );

    expect(snapshot.providerAvailable).toBe(false);
    expect(snapshot.selectedModelSelection.instanceId).toBe(NO_PROVIDER_MODEL_SELECTION.instanceId);
  });

  it("keeps providerAvailable true for draft arena selections even without a single active provider", () => {
    const snapshot = readComposerSendSnapshot(
      makeInput({
        routeKind: "draft",
        providerStatuses: [],
        multipleModelSelections: [{ instanceId: CODEX_INSTANCE, model: "gpt-5.4" }],
      }),
      { getComposerDraft: () => makeDraft({ prompt: "compare" }) },
    );

    expect(snapshot.providerAvailable).toBe(true);
  });

  it("handles a missing draft entry cleanly without throwing", () => {
    const snapshot = readComposerSendSnapshot(makeInput(), {
      getComposerDraft: () => null,
    });
    expect(snapshot.prompt).toBe("");
    expect(snapshot.images).toEqual([]);
    expect(snapshot.files).toEqual([]);
    expect(snapshot.terminalContexts).toEqual([]);
    expect(snapshot.providerAvailable).toBe(true);
  });
});

describe("resolveSessionQuestionAttachmentTarget", () => {
  it("returns null when thread id, user input, or active question is absent", () => {
    expect(
      resolveSessionQuestionAttachmentTarget({
        environmentId: ENV_ID,
        activeThreadId: null,
        pendingUserInput: makePendingUserInput("req-1", "q-1"),
        activePendingProgress: { customAnswer: "", activeQuestion: { id: "q-1" } },
      }),
    ).toBeNull();

    const target = resolveSessionQuestionAttachmentTarget({
      environmentId: ENV_ID,
      activeThreadId: THREAD_ID,
      pendingUserInput: makePendingUserInput("req-1", "q-1"),
      activePendingProgress: { customAnswer: "", activeQuestion: { id: "q-1" } },
    });
    expect(target).toBe(
      questionAttachmentDraftId(ENV_ID, THREAD_ID, RuntimeRequestId.make("req-1"), "q-1"),
    );
  });
});

describe("createComposerTypingGuardController", () => {
  it("holds arriving requests while actively typing, resets idle timeout on continued typing, and releases on idle", () => {
    let now = 1_000;
    const timers = new Map<number, { callback: () => void; fireAt: number }>();
    let nextTimerId = 1;
    const clearTimeoutSpy = vi.fn((handle: ReturnType<typeof setTimeout>) => {
      timers.delete(Number(handle));
    });
    const controller = createComposerTypingGuardController({
      now: () => now,
      setTimeout: (callback, ms) => {
        const id = nextTimerId++;
        timers.set(id, { callback, fireAt: now + ms });
        return id as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeout: clearTimeoutSpy,
    });

    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);

    controller.sync("thread:1", []);
    const initialSnapshot = controller.getHeldRequestIds();
    expect(initialSnapshot.size).toBe(0);
    expect(listener).not.toHaveBeenCalled();

    controller.onFocus();
    controller.onDraftChange();
    now += 200;
    controller.sync("thread:1", ["req-1"]);
    expect(controller.getHeldRequestIds().has("req-1")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    // Identical sync is a no-op and keeps the snapshot reference stable.
    const heldSnapshot = controller.getHeldRequestIds();
    controller.sync("thread:1", ["req-1"]);
    expect(controller.getHeldRequestIds()).toBe(heldSnapshot);
    expect(listener).toHaveBeenCalledTimes(1);

    // Continued typing reschedules the idle timer forward.
    now += 500;
    controller.onDraftChange();
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
    const activeTimer = [...timers.values()][0];
    expect(activeTimer?.fireAt).toBe(now + COMPOSER_TYPING_IDLE_MS);

    // Firing the idle timer releases held requests and notifies once.
    now = activeTimer!.fireAt;
    activeTimer!.callback();
    expect(controller.getHeldRequestIds().size).toBe(0);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    controller.dispose();
  });

  it("releases held requests on blur or send and cleans up pending timers on dispose", () => {
    let now = 5_000;
    const activeTimerIds = new Set<number>();
    let nextTimerId = 1;
    const controller = createComposerTypingGuardController({
      now: () => now,
      setTimeout: () => {
        const id = nextTimerId++;
        activeTimerIds.add(id);
        return id as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimeout: (handle) => {
        activeTimerIds.delete(Number(handle));
      },
    });

    controller.sync("thread:1", []);
    controller.onFocus();
    controller.onDraftChange();
    now += 100;
    controller.sync("thread:1", ["req-a"]);
    expect(controller.getHeldRequestIds().has("req-a")).toBe(true);
    expect(activeTimerIds.size).toBe(1);

    controller.onSend();
    expect(controller.getHeldRequestIds().size).toBe(0);
    expect(activeTimerIds.size).toBe(0);

    // Scope switch resets lastTypedAt while preserving focus; typing in the new scope holds arriving requests and dispose clears timers.
    controller.sync("thread:2", []);
    controller.onDraftChange();
    now += 100;
    controller.sync("thread:2", ["req-b"]);
    expect(controller.getHeldRequestIds().has("req-b")).toBe(true);
    expect(activeTimerIds.size).toBe(1);

    controller.dispose();
    expect(activeTimerIds.size).toBe(0);

    // Re-syncing a new request after blur does not hold it.
    controller.onBlur();
    now += 100;
    controller.sync("thread:2", ["req-b", "req-c"]);
    expect(controller.getHeldRequestIds().size).toBe(0);
  });
});
