import { createFileRoute, redirect } from "@tanstack/react-router";

import { automationsTargetForScheduledTask } from "../components/automations/automations.logic";
import { validateScheduledTasksSearch } from "../components/settings/scheduledTasksSettings.logic";

// Scheduled tasks now live on Automations. Old links and saved chat messages still land here.
export const Route = createFileRoute("/_chat/settings/scheduled-tasks")({
  validateSearch: validateScheduledTasksSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ ...automationsTargetForScheduledTask(search), replace: true });
  },
});
