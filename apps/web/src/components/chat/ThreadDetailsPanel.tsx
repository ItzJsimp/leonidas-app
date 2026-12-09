import type {
  EditorId,
  EnvironmentId,
  ProjectId,
  ProjectScript,
  ProviderInstanceId,
  ResolvedKeybindingsConfig,
  ThreadId,
} from "@t3tools/contracts";
import { lazy, Suspense, type ComponentProps } from "react";

import type { DraftId } from "../../composerDraftStore";
import type { EnvMode, EnvironmentOption } from "../BranchToolbar.logic";
import type { NewProjectScriptInput, ProjectScriptActionResult } from "../ProjectScriptsControl";
import { ThreadDetailsCard } from "./ThreadDetailsCard";
import type { ThreadDetailsUsageProps } from "./ThreadDetailsUsage";
import type { ThreadBackgroundTasks } from "./ThreadBackgroundTasksPanel";

const ThreadDetailsPanelBody = lazy(() => import("./ThreadDetailsPanelBody"));

export interface ThreadDetailsPanelProps extends Pick<
  ComponentProps<typeof ThreadDetailsCard>,
  "anchor" | "handle" | "onPresentationChange"
> {
  forceNewWorktree?: boolean;
  environmentId: EnvironmentId;
  threadId: ThreadId;
  draftId?: DraftId;
  activeProjectName: string | undefined;
  activeProjectScripts: ReadonlyArray<ProjectScript> | undefined;
  preferredScriptId: string | null;
  keybindings: ResolvedKeybindingsConfig;
  availableEditors: ReadonlyArray<EditorId>;
  showOpenInPicker: boolean;
  gitCwd: string | null;
  isGitRepo: boolean;
  envLocked: boolean;
  availableEnvironments: readonly EnvironmentOption[];
  autoEnvironmentLabel?: string | undefined;
  onAutoEnvironment?: (() => void) | undefined;
  onEnvironmentChange: (environmentId: EnvironmentId) => void;
  onEnvModeChange: (mode: EnvMode) => void;
  /** The thread's env mode as ChatView resolves it. */
  envMode: EnvMode;
  activeThreadBranchOverride?: string | null;
  onActiveThreadBranchOverrideChange?: (branch: string | null) => void;
  startFromOrigin: boolean;
  onStartFromOriginChange: (startFromOrigin: boolean) => void;
  onCheckoutPullRequestRequest?: (reference: string) => void;
  onComposerFocusRequest: () => void;
  onOpenChanges?: () => void;
  onRunProjectScript: (script: ProjectScript) => void;
  onAddProjectScript: (input: NewProjectScriptInput) => Promise<ProjectScriptActionResult>;
  onUpdateProjectScript: (
    scriptId: string,
    input: NewProjectScriptInput,
  ) => Promise<ProjectScriptActionResult>;
  onDeleteProjectScript: (scriptId: string) => Promise<ProjectScriptActionResult>;
  /** Context window and account limits, shown below the run details. */
  usage: ThreadDetailsUsageProps;
  backgroundTasks?: ThreadBackgroundTasks;
  /** Project and provider account whose instruction files the editor opens. */
  instructions?: {
    projectId: ProjectId;
    projectName: string;
    providerInstanceId: ProviderInstanceId;
    driver: string;
  };
}

export function ThreadDetailsPanel(props: ThreadDetailsPanelProps) {
  return (
    <ThreadDetailsCard
      threadRef={{ environmentId: props.environmentId, threadId: props.threadId }}
      anchor={props.anchor}
      handle={props.handle}
      onPresentationChange={props.onPresentationChange}
    >
      {(density) => (
        <Suspense fallback={null}>
          <ThreadDetailsPanelBody props={props} density={density} />
        </Suspense>
      )}
    </ThreadDetailsCard>
  );
}
