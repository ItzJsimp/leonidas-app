import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { useState } from "react";

import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { useProjects } from "~/state/entities";
import { useEnvironmentProviders, usePrimaryEnvironmentId } from "~/state/environments";

import { WindowEmpty } from "../../twoState/RailWindow";
import { buildSkillHome, firstSentence, mergeProviderSkills } from "./skillHome";

const NO_PREFS = { starred: [], recent: [] } as const;

const NOTHING = (
  <WindowEmpty
    title="Nothing to set yet"
    line="Add a project and connect an agent. Then each skill gets a switch here."
    action={{ label: "Connect an agent", to: "/settings/providers" }}
  />
);

/** Every skill with a switch for one project. Off hides it there; the files do not change. */
export function ProjectSkills() {
  const environmentId = usePrimaryEnvironmentId();
  return environmentId ? <ProjectSkillsOn environmentId={environmentId} /> : NOTHING;
}

function ProjectSkillsOn({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const providers = useEnvironmentProviders().get(environmentId as never);
  const projects = useProjects().filter((project) => project.environmentId === environmentId);
  const { defaultProjectRef } = useHandleNewThread();
  const [chosen, setChosen] = useState<ProjectId | null>(null);
  const project =
    projects.find((candidate) => candidate.id === (chosen ?? defaultProjectRef?.projectId)) ??
    projects[0];
  const settings = useEnvironmentSettings(environmentId);
  const updateSettings = useUpdateEnvironmentSettings(environmentId);

  const skills = mergeProviderSkills(providers ?? []);
  if (!project || skills.length === 0) return NOTHING;

  const overrides = settings.projectSettingsOverrides[project.id];
  const off = new Set((overrides?.skillsOff ?? []).map((name) => name.toLowerCase()));
  const setOn = (name: string, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(name.toLowerCase());
    else next.add(name.toLowerCase());
    updateSettings({
      projectSettingsOverrides: {
        [project.id]: { ...overrides, skillsOff: [...next] },
      },
    });
  };
  const offHere = skills.filter((skill) => off.has(skill.name.toLowerCase())).length;
  const jobs = buildSkillHome(skills, NO_PREFS, {}).jobs;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={project.id} onValueChange={(value) => setChosen(value as ProjectId)}>
          <SelectTrigger size="sm" className="w-auto min-w-48 max-sm:min-h-11" aria-label="Project">
            <SelectValue>{project.title}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {projects.map((candidate) => (
              <SelectItem key={candidate.id} value={candidate.id}>
                {candidate.title}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <p className="text-sm text-muted-foreground tabular-nums">
          {skills.length - offHere} on · {offHere} off here
        </p>
      </div>
      <div className="columns-1 gap-6 lg:columns-2">
        {jobs.map((job) => (
          <section key={job.id} aria-label={job.label} className="mb-5 break-inside-avoid">
            <h2 className="mb-2 text-sm font-semibold">{job.label}</h2>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card py-1">
              {job.skills.map((skill) => {
                const isOff = off.has(skill.name.toLowerCase());
                return (
                  <li key={skill.name}>
                    <div className="flex min-h-11 items-center gap-3 px-4 py-2">
                      <span className={cn("flex min-w-0 flex-1 flex-col", isOff && "opacity-60")}>
                        <span className="truncate text-sm font-medium">{skill.name}</span>
                        <span className="line-clamp-1 text-xs text-muted-foreground">
                          {firstSentence(skill.shortDescription ?? skill.description)}
                        </span>
                      </span>
                      <Switch
                        checked={!isOff}
                        aria-label={`Use ${skill.name} in ${project.title}`}
                        onCheckedChange={(on) => setOn(skill.name, on)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
