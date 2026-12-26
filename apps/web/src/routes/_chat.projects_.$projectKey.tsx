import { createFileRoute, Navigate } from "@tanstack/react-router";

import { useProjectsFirst } from "../components/projectChat/useProjectChat";
import { ProjectSettingsWindow } from "../components/projectSettings/ProjectSettingsWindow";
import { useServerConfigs } from "../state/entities";

function ProjectSettingsRoute() {
  const { projectKey } = Route.useParams();
  const projectsFirst = useProjectsFirst();
  // The switch is a server setting, so no answer exists before the first server connects.
  if (useServerConfigs().size === 0) return null;
  if (projectsFirst) return <ProjectSettingsWindow projectKey={projectKey} />;
  return (
    <Navigate
      to="/settings/projects"
      search={{ project: projectKey, machine: undefined }}
      replace
    />
  );
}

export const Route = createFileRoute("/_chat/projects_/$projectKey")({
  component: ProjectSettingsRoute,
});
