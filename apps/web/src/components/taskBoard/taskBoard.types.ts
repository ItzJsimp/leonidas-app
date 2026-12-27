import type {
  TaskBoardGateEdit,
  TaskBoardProperties,
  TaskBoardRequestAnswer,
  TaskBoardTaskPriority,
  TaskBoardTaskStatus,
  TaskBoardTeamMember,
  TaskBoardWorkspaceProject,
  TaskPropertyValue,
} from "@t3tools/contracts";

import type { TaskConflict } from "./taskConflict.logic";
import type { PropertyChange } from "./useTaskProperties";
import type { AreaOption } from "./privateArea.logic";
import type { TaskView, TriageSuggestion } from "./taskBoard.logic";

/** Everything the Tasks views need to render and act on tasks, supplied by `TasksPage`. */
export type TaskContext = {
  readonly member: string;
  /** The viewer's team name, and the roster that maps logins to names. */
  readonly viewer: string;
  readonly team: ReadonlyArray<TaskBoardTeamMember>;
  readonly now: number;
  readonly aiosRoot: string | null;
  readonly projects: ReadonlyArray<TaskBoardWorkspaceProject>;
  /** The Areas a task can be private in. Empty outside a business workspace. */
  readonly areas: ReadonlyArray<AreaOption>;
  /** The custom properties of every project, and the save for adding, changing or deleting one. */
  readonly properties: {
    readonly byProject: TaskBoardProperties;
    readonly canEdit: boolean;
    /** Resolves null when saved, else the text to show in the form. */
    readonly save: (change: PropertyChange) => Promise<string | null>;
    /** How many tasks hold a value for the property. */
    readonly countValues: (slug: string, key: string) => number;
  };
};

/** Mutations the views can trigger. Every call is fire-and-forget; the page reports failures and refreshes. */
export type TaskActions = {
  readonly canEdit: boolean;
  /** Answers a Request card. Resolves true when the card changed. */
  readonly answerRequest: (task: TaskView, answer: TaskBoardRequestAnswer) => Promise<boolean>;
  /** A note, when given, is saved with the change in the same write. */
  readonly setStatus: (task: TaskView, status: TaskBoardTaskStatus, note?: string) => void;
  /** Returns a card in review to in progress. It needs a new proof before it can close itself. */
  readonly sendBack: (task: TaskView, note: string) => void;
  /** Renames the task. The caller trims the text and skips an empty or unchanged title. */
  readonly setTitle: (task: TaskView, title: string) => void;
  readonly setPriority: (task: TaskView, priority: TaskBoardTaskPriority) => void;
  readonly setDue: (task: TaskView, due: string | null) => void;
  /** Sets one custom property value; `null` clears it. */
  readonly setProperty: (task: TaskView, key: string, value: TaskPropertyValue | null) => void;
  readonly setMilestone: (task: TaskView, milestone: string | null) => void;
  /** Claims the task for the current member and moves it to in progress. */
  readonly claim: (task: TaskView) => void;
  readonly release: (task: TaskView) => void;
  /** Gives the task to a teammate; `null` makes it available to anyone. */
  readonly setAssignee: (task: TaskView, assignee: string | null) => void;
  /** Makes the task private in an Area (Home keeps a masked row); `null` makes it public. */
  readonly setPrivateArea: (task: TaskView, area: string | null) => void;
  /** `null` unlinks the task from its project. */
  readonly linkProject: (task: TaskView, slug: string | null) => void;
  /** Publishes the task to (or withdraws it from) its project's shared board. */
  readonly setShared: (task: TaskView, shared: boolean) => void;
  /** Starts a new agent thread for the task, claims it and opens the thread. */
  readonly sendToAgent: (task: TaskView) => void;
  /** Starts one agent thread for several small tasks of the same project and claims them all. */
  readonly sendBatchToAgent: (tasks: ReadonlyArray<TaskView>) => void;
  /** Writes suggested effort and labels onto each card; returns how many cards changed. */
  readonly organize: (
    changes: ReadonlyArray<{ task: TaskView; suggestion: TriageSuggestion }>,
  ) => void;
  readonly addNote: (task: TaskView, note: string) => void;
  /** Edits that could not reach the server, sent again when the connection returns. */
  readonly offline: {
    readonly count: number;
    readonly retrying: boolean;
    readonly retry: () => void;
    readonly discard: () => void;
  };
  /** The last edit the server refused as out of date; null when there is none. */
  readonly conflict: TaskConflict | null;
  /** Saves the refused change over the newer card (`true`) or drops it (`false`). */
  readonly resolveConflict: (apply: boolean) => void;
  /** Opens a chat that is linked to the task. */
  readonly openChat: (threadId: string) => void;
  /** Adds, rewrites, removes or reorders the card's Done when items. */
  readonly editGates: (task: TaskView, edits: ReadonlyArray<TaskBoardGateEdit>) => void;
  /** Ticks or clears one Done when item, numbered from 1. */
  readonly tickGate: (task: TaskView, item: number, done: boolean) => void;
  /** True while a mutation for this task is in flight. */
  readonly isBusy: (taskId: string) => boolean;
  /** Whether the task's project has a GitHub repository to share through. */
  readonly canShare: (task: TaskView) => boolean;
  /** Whether the task is linked to a project this environment can start an agent in. */
  readonly canSendToAgent: (task: TaskView) => boolean;
};
