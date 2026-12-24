import { createFileRoute } from "@tanstack/react-router";

import { CaptureSettingsPanel } from "../components/settings/SettingsTabPanels";

export const Route = createFileRoute("/_chat/settings/snap-shot")({
  component: CaptureSettingsPanel,
});
