import { createFileRoute } from "@tanstack/react-router";

import { SettingsPagePanel } from "../components/settings/SettingsPanels";

function SettingsThreadsRoute() {
  return <SettingsPagePanel page="threads" />;
}

export const Route = createFileRoute("/_chat/settings/threads")({
  component: SettingsThreadsRoute,
});
