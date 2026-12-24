import { IntegrationsSettingsPanel } from "./IntegrationsSettings";
import { LimitsSettings } from "./LimitsSettings";
import { McpServersSettingsPanel } from "./McpServersSettings";
import { AboutSettingsSections, ArchivedThreadsPanel, SettingsPagePanel } from "./SettingsPanels";
import { SnapShotSettings } from "./SnapShotSettings";
import { SourceControlSettingsPanel } from "./SourceControlSettings";
import { DictationTriggerSettings } from "./DictationTriggerSettings";
import { VoiceLimitRow } from "./VoiceLimitRow";
import { VoiceSettingsRow } from "./VoiceSettingsRow";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

// Each tab is a list of panels. A panel inside a SettingsPageContainer adds only its sections.

export function AgentsSettingsPanel() {
  return (
    <SettingsPageContainer>
      <SettingsPagePanel page="agents" />
      <IntegrationsSettingsPanel view="browser" />
      <IntegrationsSettingsPanel view="devices" />
      <McpServersSettingsPanel />
    </SettingsPageContainer>
  );
}

export function CodeSettingsPanel() {
  return (
    <SettingsPageContainer>
      <SourceControlSettingsPanel />
      <SettingsPagePanel page="code" />
    </SettingsPageContainer>
  );
}

export function CaptureSettingsPanel() {
  return (
    <SettingsPageContainer>
      <SettingsSection id={searchableSetting("voice").id} title="Voice">
        <VoiceSettingsRow />
        <DictationTriggerSettings />
        <VoiceLimitRow />
      </SettingsSection>
      <SnapShotSettings />
    </SettingsPageContainer>
  );
}

export function SystemSettingsPanel() {
  return (
    <SettingsPageContainer>
      <SettingsPagePanel page="system" />
      <LimitsSettings />
      <AboutSettingsSections />
      <ArchivedThreadsPanel />
    </SettingsPageContainer>
  );
}
