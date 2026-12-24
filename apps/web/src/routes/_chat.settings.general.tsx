import { createFileRoute } from "@tanstack/react-router";

import { SettingsPagePanel } from "../components/settings/SettingsPanels";

function SettingsGeneralRoute() {
  return <SettingsPagePanel page="general" />;
}

export const Route = createFileRoute("/_chat/settings/general")({
  component: SettingsGeneralRoute,
});
