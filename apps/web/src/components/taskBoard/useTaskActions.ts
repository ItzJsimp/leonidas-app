import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import {
  type EnvironmentId,
  type ProjectId,
  type ThreadId,
  type TaskBoardRequestAnswer,
  type TaskBoardWorkspaceProject,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useAtomValue } from "@effect/atom-react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { readProjects, readThreadShell, useProjects } from "~/state/entities";
import { taskBoardCardUpdate, taskBoardRequestAnswer, taskBoardShare } from "~/state/taskBoard";
import { workspaceScopeInput } from "~/components/workspace/aiosWorkspace.logic";
import { activeWorkspaceId } from "~/components/workspace/aiosWorkspaceStore";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { toastManager } from "~/components/ui/toast";

import {
  buildBatchPrompt,
  buildTaskPrompt,
  type TaskView,
  type TriageSuggestion,
} from "./taskBoard.logic";
import type { TaskActions } from "./taskBoard.types";
import { isOfflineFailure, replayPatch } from "./offlineQueue.logic";
import { canReapply, isStaleFailure, type TaskConflict } from "./taskConflict.logic";
import { editLabel, inversePatch, type CardPatch } from "./taskUndo.logic";
import { useOfflineQueue } from "./useOfflineQueue";
import { useTaskUndo, type TaskUndo } from "./useTaskUndo";
import { claimPatch, failureText, pickLaunchProject, planSend } from "./useTaskActions.logic";

export type UseTaskActionsInput = {
  readonly environmentId: EnvironmentId | null;
  /** The signed-in member that every change is recorded against. */
  readonly member: string;
  readonly aiosRoot: string | null;
  readonly projects: ReadonlyArray<TaskBoardWorkspaceProject>;
  /** The project section selected on the page; the fallback project for sending to an agent. */
  readonly selectedSlug: string | null;
  /** Re-reads the task queries; called after every command settles. */
  readonly refresh: () => void;
};

export type UseTaskActionsResult = {
  readonly actions: TaskActions;
  /** Publishes every open card linked to the project to its shared board. */
  readonly shareSection: (projectId: ProjectId) => void;
  readonly isSharingSection: boolean;
  /** The undo history and toast; the bulk bar records its steps here too. */
  readonly undo: TaskUndo;
};

/**
 * Implements the mutations the Tasks views trigger. Every call is fire and forget: failures
 * surface as a toast and the queries refresh once the command settles, so the views never hold
 * optimistic state.
 */
export function useTaskActions(input: UseTaskActionsInput): UseTaskActionsResult {
  const { environmentId, projects: sections } = input;
  const navigate = useNavigate();
  const environmentProjects = useProjects();
  const runCardUpdate = useAtomCommand(taskBoardCardUpdate, { reportFailure: false });
  const canEdit = useAtomValue(taskBoardCardUpdate.permissionAtom(environmentId));
  const runRequestAnswer = useAtomCommand(taskBoardRequestAnswer, { reportFailure: false });
  const runShare = useAtomCommand(taskBoardShare, { reportFailure: false });
  const handleNewThread = useNewThreadHandler();
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [isSharingSection, setSharingSection] = useState(false);
  const [conflict, setConflict] = useState<TaskConflict | null>(null);
  const undo = useTaskUndo();

  const hasLaunchProject = useMemo(
    () => environmentProjects.some((project) => project.environmentId === environmentId),
    [environmentId, environmentProjects],
  );

  // Handlers read the latest props through this ref so their identity never changes.
  const latest = useRef({
    input,
    runCardUpdate,
    runRequestAnswer,
    runShare,
    handleNewThread,
    navigate,
    undo,
  });
  latest.current = {
    input,
    runCardUpdate,
    runRequestAnswer,
    runShare,
    handleNewThread,
    navigate,
    undo,
  };

  const report = useCallback((title: string, description: string) => {
    toastManager.add({ type: "error", title, description });
  }, []);

  const reportResult = useCallback(
    (result: AtomCommandResult<unknown, unknown>, title: string): boolean => {
      if (result._tag === "Success") return true;
      if (!isAtomCommandInterrupted(result)) {
        report(title, failureText(squashAtomCommandFailure(result), "Please try again."));
      }
      return false;
    },
    [report],
  );

  const sectionProjectId = useCallback((task: TaskView): ProjectId | null => {
    const { projects } = latest.current.input;
    return projects.find((project) => project.slug === task.section)?.projectId ?? null;
  }, []);

  const track = useCallback(
    async (taskIds: string | ReadonlyArray<string>, work: () => Promise<void>) => {
      const ids = typeof taskIds === "string" ? [taskIds] : taskIds;
      setBusy((current) => new Set([...current, ...ids]));
      try {
        await work();
      } finally {
        setBusy((current) => {
          const next = new Set(current);
          for (const id of ids) next.delete(id);
          return next;
        });
        latest.current.input.refresh();
      }
    },
    [],
  );

  const sendCard = useCallback(
    (task: TaskView, patch: CardPatch) => {
      const { input: current, runCardUpdate: run } = latest.current;
      if (!current.environmentId) return Promise.resolve(null);
      const environmentId = current.environmentId;
      const projectId = sectionProjectId(task);
      return run({
        environmentId,
        input: {
          ...workspaceScopeInput(activeWorkspaceId(environmentId)),
          taskId: task.id,
          actor: current.member,
          ...(projectId ? { projectId } : {}),
          ...patch,
        },
      });
    },
    [sectionProjectId],
  );

  // A refused or lost edit is kept for the user to settle, not lost behind a toast. One the server
  // refused as out of date becomes a conflict. One that never arrived waits in the offline queue.
  const settleFailure = useCallback(
    (result: AtomCommandResult<unknown, unknown>, task: TaskView, patch: CardPatch) => {
      if (result._tag === "Success") return "sent" as const;
      const failure = squashAtomCommandFailure(result);
      if (isOfflineFailure(failure)) return "offline" as const;
      if (patch.expectedUpdatedAt !== undefined && isStaleFailure(failure)) {
        const { expectedUpdatedAt: _seen, ...rest } = patch;
        setConflict({ task, patch: rest });
        return "handled" as const;
      }
      return "failed" as const;
    },
    [],
  );

  const offlineQueue = useOfflineQueue(
    async (edit, written) => {
      const patch = replayPatch(edit, written);
      const result = await sendCard(edit.task, patch);
      if (!result) return "offline";
      const outcome = settleFailure(result, edit.task, patch);
      if (outcome === "failed") reportResult(result, edit.failureTitle);
      return outcome === "sent" || outcome === "offline" ? outcome : "handled";
    },
    () => latest.current.input.refresh(),
  );
  const { enqueue } = offlineQueue;
  // Resolves the version the server saved, or null when the edit did not land.
  const updateCard = useCallback(
    (task: TaskView, patch: CardPatch, failureTitle: string): Promise<number | null> =>
      sendCard(task, patch).then((result) => {
        if (!result) return null;
        const outcome = settleFailure(result, task, patch);
        if (outcome === "offline") enqueue({ task, patch, failureTitle });
        if (outcome === "failed") reportResult(result, failureTitle);
        return outcome === "sent" && result._tag === "Success" ? result.value.updatedAt : null;
      }),
    [enqueue, reportResult, sendCard, settleFailure],
  );

  // Edits carry the version the user saw, so one made from an old view is refused rather than
  // overwriting a newer change. Notes only append, so they never conflict.
  const patchAction = useCallback(
    (task: TaskView, patch: CardPatch, failureTitle: string) => {
      let saved: number | null = null;
      const done = track(task.id, async () => {
        saved = await updateCard(
          task,
          patch.note !== undefined ? patch : { ...patch, expectedUpdatedAt: task.updatedAt },
          failureTitle,
        );
      }).then(() => saved);
      // One undo step per edit. An undo or redo goes through the normal update path with the
      // version this edit saved, so a card changed by someone else since then shows the conflict
      // banner and is never overwritten. It waits for this edit's own save, so a fast Ctrl+Z is
      // not stale.
      const inverse = inversePatch(task, patch);
      if (inverse) {
        const { note: _note, expectedUpdatedAt: _seen, ...redo } = patch;
        let version = done;
        const send = async (next: CardPatch, title: string) => {
          const seen = await version;
          if (seen === null) return false;
          version = updateCard(task, { ...next, expectedUpdatedAt: seen }, title);
          return (await version) !== null;
        };
        const id = latest.current.undo.record(editLabel(patch), {
          undo: () => send(inverse, "Could not undo the change"),
          redo: () => send(redo, "Could not redo the change"),
        });
        void done.then((at) => {
          if (at === null) latest.current.undo.drop(id);
        });
      }
      return done;
    },
    [track, updateCard],
  );

  // Opens a new chat with the task's prompt typed in but not sent, so the person can change the
  // model or the wording first and press Enter themselves. The server links the thread to the
  // card from the prompt once it is sent, so nothing is claimed here.
  const openDraftWithPrompt = useCallback(
    async (first: TaskView, text: string, selectedSlug: string | null): Promise<boolean> => {
      const { input: current, handleNewThread: newThread } = latest.current;
      const targetEnvironment = current.environmentId;
      if (!targetEnvironment) return false;
      const sectionProject = current.projects.find((item) => item.slug === first.section);
      const selectedProject =
        selectedSlug === null
          ? null
          : (current.projects.find((item) => item.slug === selectedSlug) ?? null);
      const project = pickLaunchProject({
        projects: readProjects().filter((item) => item.environmentId === targetEnvironment),
        taskProjectId: sectionProject?.projectId ?? null,
        selectedProjectId: selectedProject?.projectId ?? null,
        aiosRoot: current.aiosRoot,
      });
      if (!project) {
        report("No project to start the chat in", "Add a project to Leonidas first.");
        return false;
      }
      const opened = await newThread(scopeProjectRef(targetEnvironment, project.id));
      if (!opened) return false;
      useComposerDraftStore.getState().setPrompt(opened.draftId, text);
      return true;
    },
    [report],
  );

  const sendToAgent = useCallback(
    (task: TaskView) =>
      track(task.id, async () => {
        const { input: current, navigate: go } = latest.current;
        const targetEnvironment = current.environmentId;
        if (!targetEnvironment) return;
        const plan = planSend(
          task,
          (id) => readThreadShell(scopeThreadRef(targetEnvironment, id as ThreadId)) !== null,
        );
        if (plan.kind === "open") {
          toastManager.add({
            type: "info",
            title: "Already sent to the AI",
            description: task.title,
          });
          void go({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(
              scopeThreadRef(targetEnvironment, plan.threadId as ThreadId),
            ),
          });
          return;
        }
        await openDraftWithPrompt(
          task,
          buildTaskPrompt(task, { aiosRoot: current.aiosRoot, member: current.member }),
          current.selectedSlug,
        );
      }),
    [openDraftWithPrompt, track],
  );

  // Several small tasks of one project share a single chat, opened the same way.
  const sendBatchToAgent = useCallback(
    (tasks: ReadonlyArray<TaskView>) => {
      const first = tasks[0];
      if (!first) return Promise.resolve();
      return track(
        tasks.map((item) => item.id),
        async () => {
          const { input: current } = latest.current;
          await openDraftWithPrompt(
            first,
            buildBatchPrompt(tasks, { aiosRoot: current.aiosRoot, member: current.member }),
            null,
          );
        },
      );
    },
    [openDraftWithPrompt, track],
  );

  const organize = useCallback(
    async (changes: ReadonlyArray<{ task: TaskView; suggestion: TriageSuggestion }>) => {
      await track(
        changes.map(({ task }) => task.id),
        async () => {
          await Promise.all(
            changes.map(({ task, suggestion }) =>
              updateCard(
                task,
                {
                  ...(suggestion.effort ? { effort: suggestion.effort } : {}),
                  ...(suggestion.labels ? { labels: suggestion.labels } : {}),
                  note: "Organized automatically",
                },
                "Could not organize a task",
              ),
            ),
          );
        },
      );
    },
    [track, updateCard],
  );

  const setShared = useCallback(
    (task: TaskView, shared: boolean) =>
      track(task.id, async () => {
        const { input: current, runShare: run } = latest.current;
        const projectId = sectionProjectId(task);
        if (!current.environmentId || !projectId) {
          report("Cannot share this task", "Link this task to a project with a GitHub repository.");
          return;
        }
        const result = await run({
          environmentId: current.environmentId,
          input: { projectId, taskIds: [task.id], shared, actor: current.member },
        });
        reportResult(result, shared ? "Could not share the task" : "Could not stop sharing");
      }),
    [report, reportResult, sectionProjectId, track],
  );

  const shareSection = useCallback(
    (projectId: ProjectId) => {
      const { input: current, runShare: run } = latest.current;
      if (!current.environmentId) return;
      const environmentId = current.environmentId;
      setSharingSection(true);
      void run({
        environmentId,
        input: { projectId, shared: true, actor: current.member },
      })
        .then((result) => reportResult(result, "Could not share the open tasks"))
        .finally(() => {
          setSharingSection(false);
          latest.current.input.refresh();
        });
    },
    [reportResult],
  );

  // Sends one answer to a Request card. Resolves true when the card changed. The server refuses
  // an answer that does not fit the request, and a card changed since the person saw it.
  const answerRequest = useCallback(
    (task: TaskView, answer: TaskBoardRequestAnswer) =>
      new Promise<boolean>((resolve) => {
        void track(task.id, async () => {
          const { input: current, runRequestAnswer: run } = latest.current;
          if (!current.environmentId) return resolve(false);
          const result = await run({
            environmentId: current.environmentId,
            input: {
              ...workspaceScopeInput(activeWorkspaceId(current.environmentId)),
              taskId: task.id,
              actor: current.member,
              expectedUpdatedAt: task.updatedAt,
              answer,
            },
          });
          resolve(reportResult(result, "Could not send the answer"));
        });
      }),
    [reportResult, track],
  );

  // Keeps one identity until the busy set changes, so a memoized view can take it.
  const isBusy = useCallback((taskId: string) => busy.has(taskId), [busy]);

  const actions = useMemo<TaskActions>(
    () => ({
      canEdit,
      answerRequest,
      setStatus: (task, status, note) =>
        void patchAction(
          task,
          // A note skips the version check in patchAction, so this one carries it itself.
          note ? { status, note, expectedUpdatedAt: task.updatedAt } : { status },
          "Could not change status",
        ),
      sendBack: (task, note) =>
        void patchAction(
          task,
          { status: "in_progress", verified: false, note, expectedUpdatedAt: task.updatedAt },
          "Could not send the task back",
        ),
      setTitle: (task, title) => void patchAction(task, { title }, "Could not rename the task"),
      setDue: (task, due) => void patchAction(task, { due }, "Could not change due date"),
      setMilestone: (task, milestone) =>
        void patchAction(task, { milestone }, "Could not change milestone"),
      setProperty: (task, key, value) =>
        void patchAction(task, { props: { [key]: value } }, "Could not change the property"),
      setPriority: (task, priority) =>
        void patchAction(task, { priority }, "Could not change priority"),
      claim: (task) =>
        void patchAction(
          task,
          claimPatch(task, latest.current.input.member),
          "Could not claim the task",
        ),
      release: (task) => void patchAction(task, { claimedBy: null }, "Could not release the task"),
      setAssignee: (task, assignee) =>
        void patchAction(task, { assignee }, "Could not change the owner"),
      setPrivateArea: (task, area) =>
        void patchAction(
          task,
          { privateArea: area },
          area === null ? "Could not make the task public" : "Could not make the task private",
        ),
      linkProject: (task, slug) =>
        void patchAction(task, { projectSlug: slug }, "Could not change the project"),
      setShared: (task, shared) => void setShared(task, shared),
      sendToAgent: (task) => void sendToAgent(task),
      sendBatchToAgent: (tasks) => void sendBatchToAgent(tasks),
      organize: (changes) => void (changes.length > 0 && organize(changes)),
      addNote: (task, note) => void patchAction(task, { note }, "Could not add the note"),
      offline: {
        count: offlineQueue.queue.length,
        retrying: offlineQueue.retrying,
        retry: offlineQueue.retryNow,
        discard: offlineQueue.discard,
      },
      conflict,
      resolveConflict: (apply) => {
        if (!conflict) return;
        setConflict(null);
        // No version check this time: the user has seen what the card holds now and chose to save.
        if (apply && canReapply(conflict.patch)) {
          void track(conflict.task.id, async () => {
            await updateCard(conflict.task, conflict.patch, "Could not save your change");
          });
        }
      },
      openChat: (threadId) => {
        const { input: current, navigate: go } = latest.current;
        if (!current.environmentId) return;
        void go({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(
            scopeThreadRef(current.environmentId, threadId as ThreadId),
          ),
        });
      },
      editGates: (task, gates) => void patchAction(task, { gates }, "Could not change the items"),
      tickGate: (task, item, done) =>
        void patchAction(task, { check: [{ item, done }] }, "Could not change the item"),
      isBusy,
      canShare: (task) => {
        const project = sections.find((item) => item.slug === task.section);
        return Boolean(project?.projectId && project.repository);
      },
      canSendToAgent: () => hasLaunchProject,
    }),
    [
      answerRequest,
      isBusy,
      conflict,
      offlineQueue.queue.length,
      offlineQueue.retrying,
      offlineQueue.retryNow,
      offlineQueue.discard,
      track,
      updateCard,
      canEdit,
      hasLaunchProject,
      organize,
      patchAction,
      sections,
      sendBatchToAgent,
      sendToAgent,
      setShared,
    ],
  );

  return { actions, shareSection, isSharingSection, undo };
}
