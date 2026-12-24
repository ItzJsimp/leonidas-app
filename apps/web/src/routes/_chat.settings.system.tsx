import { createFileRoute } from "@tanstack/react-router";

import { SystemSettingsPanel } from "../components/settings/SettingsTabPanels";

export const Route = createFileRoute("/_chat/settings/system")({
  component: SystemSettingsPanel,
});
