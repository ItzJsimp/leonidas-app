import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { useT3ProjectFileScripts } from "../../hooks/useT3ProjectFileScripts";
import { BranchToolbar } from "../BranchToolbar";
import GitActionsControl from "../GitActionsControl";
import ProjectScriptsControl from "../ProjectScriptsControl";
import { DetailsPanelSections } from "./DetailsPanelSections";
import { OpenInPicker } from "./OpenInPicker";
import { ProjectInstructionsRow } from "./ProjectInstructionsRow";
import { PlanBody, useLivePlan } from "./LivePlan";
import { ThreadAutomationsPanel } from "./ThreadAutomationsPanel";
import { ThreadConnectorsPanel } from "./ThreadConnectorsPanel";
import { ThreadDetailsContext } from "./ThreadDetailsContext";
import type { ThreadDetailsPanelProps } from "./ThreadDetailsPanel";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { ThreadDetailsLimits } from "./ThreadDetailsUsage";
import { ThreadMemoryRow } from "./ThreadMemoryRow";
import { ThreadRelationshipsPanel } from "./ThreadRelationshipsControl";
import { ThreadServersPanel } from "./ThreadServersPanel";
import { ThreadTasksPanel } from "./ThreadTasksPanel";

export default function ThreadDetailsPanelBody({
  props,
}: {
  props: ThreadDetailsPanelProps;
  density: "full" | "compact" | "essential";
}) {
  const fileScripts = useT3ProjectFileScripts(
    props.environmentId,
    props.activeProjectScripts ? props.gitCwd : null,
  );
  const branchToolbarProps = {
    showGitControls: props.isGitRepo,
    environmentId: props.environmentId,
    threadId: props.threadId,
    ...(props.draftId ? { draftId: props.draftId } : {}),
    onEnvModeChange: props.onEnvModeChange,
    startFromOrigin: props.startFromOrigin,
    onStartFromOriginChange: props.onStartFromOriginChange,
    envMode: props.envMode,
    ...(props.activeThreadBranchOverride !== undefined
      ? { activeThreadBranchOverride: props.activeThreadBranchOverride }
      : {}),
    ...(props.onActiveThreadBranchOverrideChange
      ? { onActiveThreadBranchOverrideChange: props.onActiveThreadBranchOverrideChange }
      : {}),
    envLocked: props.envLocked,
    forceNewWorktree: props.forceNewWorktree ?? false,
    onComposerFocusRequest: props.onComposerFocusRequest,
    ...(props.onCheckoutPullRequestRequest
      ? { onCheckoutPullRequestRequest: props.onCheckoutPullRequestRequest }
      : {}),
  };
  const serverThread = !props.draftId;

  const project = (
    <ThreadDetailsSection
      headingId="thread-details-project-heading"
      title={props.activeProjectName ?? "Project"}
      separated={false}
    >
      <div className="flex flex-col">
        <BranchToolbar
          layout="panel"
          panelSection="workspace"
          availableEnvironments={props.availableEnvironments}
          onEnvironmentChange={props.onEnvironmentChange}
          autoEnvironmentLabel={props.autoEnvironmentLabel}
          onAutoEnvironment={props.onAutoEnvironment}
          {...branchToolbarProps}
        />
        {props.showOpenInPicker ? (
          <OpenInPicker
            keybindings={props.keybindings}
            environmentId={props.environmentId}
            availableEditors={props.availableEditors}
            openInCwd={props.gitCwd}
            displayMode="panel"
          />
        ) : null}
        {props.gitCwd && props.isGitRepo ? (
          <BranchToolbar layout="panel" panelSection="branch" {...branchToolbarProps} />
        ) : null}
        {props.activeProjectScripts ? (
          <ProjectScriptsControl
            environmentId={props.environmentId}
            displayMode="panel"
            scripts={props.activeProjectScripts}
            fileScripts={fileScripts}
            preferredScriptId={props.preferredScriptId}
            onRunScript={props.onRunProjectScript}
            onAddScript={props.onAddProjectScript}
            onUpdateScript={props.onUpdateProjectScript}
            onDeleteScript={props.onDeleteProjectScript}
          />
        ) : null}
        {props.instructions ? (
          <ProjectInstructionsRow environmentId={props.environmentId} {...props.instructions} />
        ) : null}
        {serverThread ? (
          <ThreadMemoryRow environmentId={props.environmentId} threadId={props.threadId} />
        ) : null}
      </div>
    </ThreadDetailsSection>
  );

  const changes =
    props.gitCwd && props.activeProjectName ? (
      <ThreadDetailsSection headingId="thread-details-changes-heading" title="Changes">
        <GitActionsControl
          displayMode="panel"
          compact={false}
          gitCwd={props.gitCwd}
          activeThreadRef={{ environmentId: props.environmentId, threadId: props.threadId }}
          {...(props.draftId ? { draftId: props.draftId } : {})}
          {...(props.onOpenChanges ? { onOpenChanges: props.onOpenChanges } : {})}
        />
      </ThreadDetailsSection>
    ) : null;

  const scoped = { environmentId: props.environmentId, threadId: props.threadId };
  return (
    <DetailsPanelSections
      sections={[
        { id: "plan", node: serverThread ? <ThreadPlanSection {...scoped} /> : null },
        { id: "project", node: project },
        { id: "context", node: <ThreadDetailsContext usage={props.usage} /> },
        { id: "limits", node: <ThreadDetailsLimits usage={props.usage} /> },
        { id: "connectors", node: serverThread ? <ThreadConnectorsPanel {...scoped} /> : null },
        { id: "changes", node: changes },
        {
          id: "background",
          node: serverThread ? (
            <ThreadTasksPanel {...scoped} tasks={props.backgroundTasks} />
          ) : null,
        },
        { id: "servers", node: serverThread ? <ThreadServersPanel {...scoped} /> : null },
        { id: "subagents", node: serverThread ? <ThreadRelationshipsPanel {...scoped} /> : null },
        { id: "automations", node: serverThread ? <ThreadAutomationsPanel {...scoped} /> : null },
      ]}
    />
  );
}

function ThreadPlanSection(props: { environmentId: EnvironmentId; threadId: ThreadId }) {
  const plan = useLivePlan(props.environmentId, props.threadId);
  if (!plan) return null;
  return (
    <ThreadDetailsSection headingId="thread-details-plan-heading" title="Plan">
      <PlanBody {...props} />
    </ThreadDetailsSection>
  );
}
