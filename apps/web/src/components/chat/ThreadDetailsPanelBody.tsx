import { useT3ProjectFileScripts } from "../../hooks/useT3ProjectFileScripts";
import { BranchToolbar } from "../BranchToolbar";
import GitActionsControl from "../GitActionsControl";
import ProjectScriptsControl from "../ProjectScriptsControl";
import { OpenInPicker } from "./OpenInPicker";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { ThreadAutomationsPanel } from "./ThreadAutomationsPanel";
import { ThreadRelationshipsPanel } from "./ThreadRelationshipsControl";
import { ThreadServersPanel } from "./ThreadServersPanel";
import { ThreadDetailsContext } from "./ThreadDetailsContext";
import { ThreadDetailsLimits } from "./ThreadDetailsUsage";
import type { ThreadDetailsPanelProps } from "./ThreadDetailsPanel";

export default function ThreadDetailsPanelBody({
  props,
  density,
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

  // A short panel folds Context to one line, then trims Run. Limits folds only on request.
  const hasActions = (props.activeProjectScripts?.length ?? 0) > 0 || fileScripts.length > 0;
  return (
    <>
      <ThreadDetailsSection headingId="thread-details-run-heading" title="Run" separated={false}>
        <div className="flex flex-col">
          {density !== "essential" ? (
            <BranchToolbar
              layout="panel"
              panelSection="workspace"
              availableEnvironments={props.availableEnvironments}
              onEnvironmentChange={props.onEnvironmentChange}
              autoEnvironmentLabel={props.autoEnvironmentLabel}
              onAutoEnvironment={props.onAutoEnvironment}
              {...branchToolbarProps}
            />
          ) : null}

          {density !== "essential" && props.showOpenInPicker ? (
            <OpenInPicker
              keybindings={props.keybindings}
              environmentId={props.environmentId}
              availableEditors={props.availableEditors}
              openInCwd={props.gitCwd}
              displayMode="panel"
            />
          ) : null}

          {/* Project actions are saved terminal commands. Without any, only a tall panel
              keeps the row that adds the first one. */}
          {props.activeProjectScripts &&
          (density === "full" || (density === "compact" && hasActions)) ? (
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

          {props.gitCwd && props.isGitRepo ? (
            <BranchToolbar layout="panel" panelSection="branch" {...branchToolbarProps} />
          ) : null}
          {props.gitCwd && props.activeProjectName ? (
            <GitActionsControl
              displayMode="panel"
              compact={density === "essential"}
              gitCwd={props.gitCwd}
              activeThreadRef={{
                environmentId: props.environmentId,
                threadId: props.threadId,
              }}
              {...(props.draftId ? { draftId: props.draftId } : {})}
              {...(props.onOpenChanges ? { onOpenChanges: props.onOpenChanges } : {})}
            />
          ) : null}
        </div>
      </ThreadDetailsSection>

      <ThreadDetailsContext usage={props.usage} folded={density === "essential"} />
      <ThreadDetailsLimits usage={props.usage} />

      {density === "full" && !props.draftId ? (
        <ThreadServersPanel environmentId={props.environmentId} threadId={props.threadId} />
      ) : null}

      {density === "full" && !props.draftId ? (
        <ThreadAutomationsPanel environmentId={props.environmentId} threadId={props.threadId} />
      ) : null}

      {density === "full" && !props.draftId ? (
        <ThreadRelationshipsPanel environmentId={props.environmentId} threadId={props.threadId} />
      ) : null}
    </>
  );
}
