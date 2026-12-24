import { createFileRoute } from "@tanstack/react-router";

import { CodeSettingsPanel } from "../components/settings/SettingsTabPanels";

export const Route = createFileRoute("/_chat/settings/source-control")({
  component: CodeSettingsPanel,
});
