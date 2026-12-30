import { HandoffCoordinator } from "../components/chat/HandoffCoordinator";
import { CacheNoticeCoordinator } from "../components/chat/CacheAwareness";
import { ReleaseStatusWatcher } from "../components/commandCenter/ReleaseStatusWatcher";
import { PermissionUpdateNotice } from "../components/PermissionUpdateNotice";
import { CaptureDialogHost } from "../components/capture/CaptureDialog";
import { CommunityCoordinator } from "../components/community/CommunityCoordinator";
import { ArtificialAnalysisKeyDialogHost } from "../components/chat/ArtificialAnalysisKeyDialog";
import { StuckDialogHost } from "../components/community/StuckDialog";
import { FeedbackDialogHost } from "../components/feedback/FeedbackDialog";
import { CustomSnoozeDialogHost } from "../components/CustomSnoozeDialog";
import { AddProjectToMachineDialogHost } from "../components/AddProjectToMachineDialog";
import { ReleaseHistoryDialogHost } from "../components/desktop/ReleaseHistoryDialog";
import { ConnectOnboardingDialog } from "../components/cloud/ConnectOnboardingDialog";
import { RelayClientInstallDialog } from "../components/cloud/RelayClientInstallDialog";
import { SshPasswordPromptDialog } from "../components/desktop/SshPasswordPromptDialog";
import { RegenerateTitleHintDialog } from "../components/RegenerateTitleHintDialog";
import { SnapShotCoordinator } from "../components/desktop/SnapShotCoordinator";
import { FeatureTourSpotlight } from "../features/tour/FeatureTourSpotlight";
import { ProviderUpdateLaunchNotification } from "../components/ProviderUpdateLaunchNotification";
import { DesktopUpdateLaunchNotice } from "../components/sidebar/updateEverythingRun";
import { LegacyThreadMigrationToast } from "../components/LegacyThreadMigrationToast";
import { DutyTrayCoordinator } from "../components/DutyTrayCoordinator";
import { ThreadNotificationCoordinator } from "../components/ThreadNotificationCoordinator";
import { MailNotificationCoordinator } from "../components/mail/MailNotificationCoordinator";
import { TaskCelebrationCoordinator } from "../components/taskCelebration/TaskCelebrationCoordinator";
import { ProjectCloneToastCoordinator } from "../components/ProjectCloneToastCoordinator";
import { PullRequestGuideRunCoordinator } from "../components/pullRequest/guide/PullRequestGuideRunCoordinator";
import { HostFreezeToastCoordinator } from "../components/HostFreezeToastCoordinator";
import { SlowRpcRequestToastCoordinator } from "../components/SlowRpcRequestToastCoordinator";
import { ChatGptWelcomeCoordinator } from "../components/settings/ChatGptWelcomeCoordinator";
import { UsageAnalyticsCoordinator } from "../components/usageAnalytics/UsageAnalyticsCoordinator";
import { LimitsFocusRefresh } from "../components/usage/LimitsFocusRefresh";
import { ThemeEditorHost } from "../components/settings/ThemeEditorHost";
import { isElectron } from "../env";
import { NewComputerSettingsCoordinator } from "../connection/newComputerSettings";
import { FirstLaunchTour } from "../teach/FirstLaunchTour";
import { HelpButton } from "../teach/HelpButton";

export function WelcomeDeferredHosts() {
  return (
    <>
      <CustomSnoozeDialogHost />
      <CaptureDialogHost />
      <FeedbackDialogHost />
      <StuckDialogHost />
      <CommunityCoordinator />
    </>
  );
}

export function DeferredRootHosts({
  primaryEnvironmentAuthenticated,
}: {
  readonly primaryEnvironmentAuthenticated: boolean;
}) {
  return (
    <>
      <ChatGptWelcomeCoordinator />
      <UsageAnalyticsCoordinator />
      <LimitsFocusRefresh />
      <FeatureTourSpotlight />
      <RelayClientInstallDialog />
      <ConnectOnboardingDialog />
      <SshPasswordPromptDialog />
      <RegenerateTitleHintDialog />
      <SnapShotCoordinator />
      <ThreadNotificationCoordinator />
      <NewComputerSettingsCoordinator />
      <DutyTrayCoordinator />
      <MailNotificationCoordinator />
      <CacheNoticeCoordinator />
      <HandoffCoordinator />
      <TaskCelebrationCoordinator />
      <ReleaseHistoryDialogHost />
      <CustomSnoozeDialogHost />
      <CaptureDialogHost />
      <FeedbackDialogHost />
      <StuckDialogHost />
      <ArtificialAnalysisKeyDialogHost />
      <CommunityCoordinator />
      <SlowRpcRequestToastCoordinator />
      <HostFreezeToastCoordinator />
      <PermissionUpdateNotice />
      <ReleaseStatusWatcher />
      {primaryEnvironmentAuthenticated ? <LegacyThreadMigrationToast /> : null}
      <ProjectCloneToastCoordinator />
      <AddProjectToMachineDialogHost />
      <PullRequestGuideRunCoordinator />
      {primaryEnvironmentAuthenticated ? <ProviderUpdateLaunchNotification /> : null}
      {isElectron ? <DesktopUpdateLaunchNotice /> : null}
      {/* Above the router: a theme draft is judged by walking the app, so the
          editor has to survive navigation away from settings. */}
      <ThemeEditorHost />
      <HelpButton />
      <FirstLaunchTour />
    </>
  );
}
